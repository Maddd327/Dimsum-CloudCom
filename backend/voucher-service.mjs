import {randomUUID,randomInt,createHash} from 'node:crypto';
import {calculate,catalog,requireValue,VoucherError,previewDefinition,shippingType} from './voucher-pricing.mjs';
import {changeOrder,listOperationalOrders} from './order-operations.mjs';
const uuid=()=>randomUUID();
const values=o=>Object.values(o);
export const ADMIN_HISTORY_RETENTION_MS=14*86400000;
const integer=(v,min,max,label)=>{requireValue(Number.isSafeInteger(v)&&v>=min&&v<=max,'CONFIG',label+' tidak valid.');return v;};
const text=(v,max,label)=>{requireValue(typeof v==='string'&&v.trim().length>0&&v.length<=max,'INPUT',label+' tidak valid.');return v.trim();};
export function definition(input,now){
 requireValue(input&&typeof input==='object'&&!Array.isArray(input),'CONFIG','Konfigurasi tidak valid.');
 if(input.id)requireValue(/^[a-f0-9-]{36}$/.test(input.id),'CONFIG','ID tidak valid.');
 const v={id:input.id||uuid(),name:text(input.name,100,'Nama'),description:String(input.description||'').slice(0,300),type:input.type,scope:input.scope||'all',products:input.products||[],regions:input.regions||[],reseller:input.reseller||'best',codeMode:input.codeMode||'auto',code:input.code?text(input.code,30,'Kode').toUpperCase():'',codeCount:input.codeCount??1,quota:input.quota,minPacks:input.minPacks??1,maxOrderPacks:input.maxOrderPacks||null,maxPacks:input.maxPacks??1,minSpend:input.minSpend??0,amount:input.type==='shipping'?0:input.amount,maxDiscount:input.maxDiscount||null,durationMs:input.durationMs,start:input.start??now,end:input.end,public:input.public===true,enabled:input.enabled!==false};
 requireValue(['pack','subtotal','percent','shipping','shipping-cap'].includes(v.type),'CONFIG','Jenis voucher tidak valid.');
 requireValue(['all','siomay','selected'].includes(v.scope)&&['best','exclude'].includes(v.reseller),'CONFIG','Cakupan voucher tidak valid.');
 requireValue(Array.isArray(v.products)&&v.products.length<=100&&v.products.every(id=>catalog.products.some(p=>p.id===id)),'CONFIG','Produk tidak dikenal.');
 if(v.scope==='selected'&&!shippingType(v.type))requireValue(v.products.length>0,'CONFIG','Pilih minimal satu produk.');
 integer(v.minPacks,1,1000,'Minimal pack');if(v.maxOrderPacks)integer(v.maxOrderPacks,v.minPacks,1000,'Maksimal pesanan');
 integer(v.maxPacks,1,1000,'Batas pack diskon');integer(v.minSpend,0,100000000,'Minimum belanja');integer(v.amount,0,v.type==='percent'?100:100000000,'Nominal');if(v.type!=='shipping')requireValue(v.amount>0,'CONFIG','Potongan harus lebih dari nol.');
 if(v.maxDiscount)integer(v.maxDiscount,1,100000000,'Batas nominal');integer(v.quota,1,10000,'Kuota');integer(v.codeCount,1,100,'Jumlah kode');integer(v.durationMs,60000,365*86400000,'Durasi');
 requireValue(Number.isFinite(v.start)&&Number.isFinite(v.end)&&v.end>v.start&&v.end>now,'CONFIG','Periode klaim tidak valid.');
 requireValue(['manual','auto'].includes(v.codeMode),'CONFIG','Mode kode tidak valid.');
 if(v.codeMode==='manual')requireValue(/^[A-Z0-9_-]{1,30}$/.test(v.code)&&v.codeCount===1,'CONFIG','Kode manual hanya untuk satu kode.');
 requireValue(Array.isArray(v.regions)&&v.regions.length<=30&&v.regions.every(r=>typeof r==='string'&&r.trim()&&r.length<=80),'CONFIG','Wilayah tidak valid.');
 if(shippingType(v.type))requireValue(v.regions.length>0,'CONFIG','Masukkan wilayah ongkir.');
 requireValue(!v.public||shippingType(v.type),'CONFIG','Beranda hanya menampilkan voucher ongkir.');return v;
}
function expire(s,now,scoped=false){
 for(const o of values(s.orders))if(o.status==='reserved'&&o.expiresAt<=now){o.status='expired';for(const c of values(s.claims))if(c.reservation===o.id)c.reservation=null;}
 if(scoped)return {deletedAudit:0,retentionDays:14};
 // Remember when legacy distributions stopped before their activity log expires.
 for(const v of values(s.issuances))if(!v.enabled&&!v.stoppedAt)v.stoppedAt=v.archivedAt||values(s.audit).filter(a=>a.issuanceId===v.id&&a.action==='Distribusi diubah'&&a.enabled!==true).reduce((latest,a)=>Math.max(latest,a.at),0)||now;
 let deletedAudit=0;
 for(const [id,event]of Object.entries(s.audit))if(event.at<=now-ADMIN_HISTORY_RETENTION_MS){delete s.audit[id];deletedAudit++;}
 // Ownership, issuance IDs, orders and idempotency records outlive admin activity.
 for(const [id,session]of Object.entries(s.sessions))if(session.until<=now)delete s.sessions[id];
 for(const [id,l]of Object.entries(s.limits))if(l.until<now-86400000)delete s.limits[id];
 return {deletedAudit,retentionDays:14};
}
function waitingGifts(s,now,id){return values(s.attempts).filter(a=>a.issuanceId===id&&!a.claimId&&a.offerExpiresAt>now);}
function giftOffer(s,a,now){
 const v=s.issuances[a.issuanceId],c=s.campaigns[a.campaignId];
 if(!v||a.claimId||a.offerExpiresAt<=now||!v.enabled||v.start>now||v.end<=now)return null;
 return {id:a.id,issuanceId:v.id,campaignId:a.campaignId,name:c?.name||v.name,description:c?.description||'',expiresAt:Math.min(a.offerExpiresAt,v.end),voucher:v};
}
function claim(s,owner,v,now){
 requireValue(v&&v.enabled&&v.start<=now&&v.end>now&&v.claimed<v.quota,'UNAVAILABLE','Voucher tidak tersedia.',404);
 const existing=values(s.claims).find(c=>c.owner===owner&&c.issuanceId===v.id);
 requireValue(!existing,'CLAIMED','Voucher ini sudah Anda klaim.',409);
 requireValue(v.claimed+waitingGifts(s,now,v.id).filter(a=>a.owner!==owner).length<v.quota,'UNAVAILABLE','Jatah voucher sedang menunggu klaim penerima hadiah.',404);
 const c={id:uuid(),owner,issuanceId:v.id,claimedAt:now,expiresAt:now+v.durationMs,usedAt:null,reservation:null,orderId:null};s.claims[c.id]=c;v.claimed++;
 for(const a of waitingGifts(s,now,v.id))if(a.owner===owner)a.claimId=c.id;
 return c;
}
function own(s,owner,id,now){const c=values(s.claims).find(c=>c.owner===owner&&c.issuanceId===id);requireValue(c,'OWNERSHIP','Voucher bukan milik browser ini.',403);requireValue(!c.usedAt&&c.expiresAt>now,'EXPIRED','Voucher sudah dipakai atau kedaluwarsa.',409);return c;}
export function buildWhatsApp(o,proof=''){
 const p=o.pricing;
 const lines=['Halo Dimsum Busipit, saya ingin melakukan pemesanan.','',`Referensi pesanan: ${o.reference}`,'','🛒 DAFTAR PESANAN','',...p.items.map((i,n)=>`${n+1}. ${i.name}\n   ${i.qty} pack × Rp ${i.basePrice.toLocaleString('id-ID')} = Rp ${(i.qty*i.basePrice).toLocaleString('id-ID')}`),'',`Subtotal harga normal: Rp ${p.subtotal.toLocaleString('id-ID')}`];
 if(p.resellerDiscount){lines.push(`Diskon reseller (${p.packCount} pack): -Rp ${p.resellerDiscount.toLocaleString('id-ID')}`,...p.resellerLines.map(l=>`   ${l.qty} pack × Rp ${l.perPack.toLocaleString('id-ID')} = -Rp ${l.discount.toLocaleString('id-ID')} (${l.name})`));}
 for(const v of p.applied.filter(v=>!shippingType(v.type)))lines.push(`Voucher ${v.code}: -Rp ${v.discount.toLocaleString('id-ID')}`,...v.lines.map(l=>`   ${l.qty} pack × Rp ${l.perPack.toLocaleString('id-ID')} = -Rp ${l.discount.toLocaleString('id-ID')} (${l.name})`));
 lines.push(`Total Produk: Rp ${p.total.toLocaleString('id-ID')}`);
 if(p.shipping)lines.push(`Voucher ongkir ${p.shipping.code}: ${p.shipping.coverage==='full'?'Gratis ongkir':'Subsidi maksimal Rp '+p.shipping.coverage.toLocaleString('id-ID')}${p.shipping.cap?' (batas Rp '+p.shipping.cap.toLocaleString('id-ID')+')':''} · ${o.customer.region}`);
 lines.push('Ongkir: Dikonfirmasi terpisah oleh penjual','','👤 DATA PELANGGAN','',`Nama: ${o.customer.customerName}`,`Nomor HP: ${o.customer.customerPhone}`,`Pengambilan: ${o.customer.pickup==='delivery'?'Delivery':'Ambil sendiri'}`,`Alamat: ${o.customer.address}`,`Pembayaran: ${o.method==='COD'?'COD — uang pas':'QRIS'}`,`Catatan: ${o.customer.note}`);
 if(o.method==='QRIS')lines.push(`Nominal pembayaran produk: Rp ${p.total.toLocaleString('id-ID')}`,'Status: Pelanggan menyatakan sudah bayar; mohon verifikasi pembayaran.',proof||'Bukti pembayaran: Belum dilampirkan; bisa dikirim langsung di chat ini.');
 lines.push('','Mohon konfirmasi ketersediaan produk, ongkir, dan pesanan saya.','Terima kasih.');return lines.join('\n');
}
export function createService(db,{clock,draw=()=>randomInt(1000000),failureHook,scoped=false}={}){
 async function run(fn){return db.transaction(async(s,dbNow)=>{const now=clock?clock():dbNow;const maintenance=expire(s,now,scoped);const result=await fn(s,now,maintenance);if(failureHook)await failureHook();return {now,...result};});}
 function log(s,now,action,details){const id=uuid();s.audit[id]={id,at:now,action,...details};}
 return {
  // Keep each API request under one database lock and one commit. Each service
  // operation still rolls back independently, so failed actions retain only
  // their completed rate-limit checks, never a partially changed voucher.
  async request(operation,scope){
   const outcome=await db.transaction(async(s,dbNow)=>{
    const scoped=createService({transaction:async fn=>{
     const before=structuredClone(s);
     try{return await fn(s,dbNow);}catch(error){for(const key of Object.keys(s))s[key]=before[key];throw error;}
    }},{clock,draw,failureHook,scoped:!!scope});
    try{return {result:await operation(scoped)};}catch(error){return {error};}
   },scope);
   if(outcome.error)throw outcome.error;return outcome.result;
  },
  session(token,until,remove=false,loginLimit){return run((s,now)=>{const id=createHash('sha256').update(token).digest('hex');if(remove){delete s.sessions[id];return {authenticated:false};}if(until){s.sessions[id]={id,until};if(loginLimit)delete s.limits[loginLimit];}return {authenticated:!!s.sessions[id]&&s.sessions[id].until>now};});},
  throttle(key,max=60,windowMs=60000){return run((s,now)=>{let l=s.limits[key];if(!l||l.until<=now)l=s.limits[key]={count:0,until:now+windowMs};requireValue(l.count<max,'RATE','Terlalu banyak percobaan. Coba lagi nanti.',429);l.count++;return {};});},
  public(){return run((s,now)=>({offers:values(s.issuances).filter(v=>v.public&&v.enabled&&v.start<=now&&v.end>now&&v.claimed+waitingGifts(s,now,v.id).length<v.quota).map(v=>({...v,remaining:v.quota-v.claimed-waitingGifts(s,now,v.id).length})),campaigns:values(s.campaigns).filter(c=>c.enabled&&c.start<=now&&c.end>now).map(c=>({id:c.id,name:c.name,description:c.description||'',period:String(Math.floor((now-c.start)/c.periodMs)),periodEndsAt:Math.min(c.end,c.start+(Math.floor((now-c.start)/c.periodMs)+1)*c.periodMs)}))}));},
  wallet(owner){return run((s,now)=>({gifts:values(s.attempts).filter(a=>a.owner===owner).map(a=>giftOffer(s,a,now)).filter(Boolean),claims:values(s.claims).filter(c=>c.owner===owner).map(c=>({...c,owner:undefined,voucher:s.issuances[c.issuanceId],holdExpiresAt:c.reservation?s.orders[c.reservation]?.expiresAt:null,status:c.usedAt?'used':c.reservation?'reserved':c.expiresAt<=now?'expired':'active'})),orders:values(s.orders).filter(o=>o.owner===owner&&o.status==='confirmed').map(o=>({...o,owner:undefined}))}));},
  check(code){return run((s,now)=>{const v=values(s.issuances).find(v=>v.code===String(code).trim().toUpperCase()&&v.enabled&&v.end>now&&v.start<=now&&v.claimed<v.quota);requireValue(v,'INVALID','Kode tidak valid atau tidak tersedia.',404);return {voucher:v};});},
  claim(owner,id){return run((s,now)=>{const c=claim(s,owner,s.issuances[id],now);log(s,now,'Klaim',{issuanceId:id,claimId:c.id});return {claim:{...c,owner:undefined,voucher:s.issuances[id]}};});},
  quote(owner,input){return run((s,now)=>{
   requireValue(Array.isArray(input.vouchers||[])&&(input.vouchers||[]).length<=3,'STACK','Maksimal tiga voucher.');
   const rejected=[],vs=[];
   for(const id of input.vouchers||[]){try{const c=own(s,owner,id,now);requireValue(!c.reservation,'RESERVED','Voucher sedang dipakai pada pembayaran lain.',409);vs.push(s.issuances[id]);}catch(e){if(e.code==='OWNERSHIP')throw e;rejected.push({id,reason:e.message});}}
   const pricing=calculate(input.items,vs,input,s.products);pricing.rejected.push(...rejected);
   if(input.includeAvailability!==true)return {pricing};
   // Assess only this browser's claims, inside the same quote transaction/request.
   // Remove rejected selections before checking what else could benefit the cart.
   const applied=vs.filter(v=>pricing.applied.some(a=>a.id===v.id));
   const availability=values(s.claims).filter(c=>c.owner===owner&&!c.usedAt&&c.expiresAt>now).map(c=>{
    const v=s.issuances[c.issuanceId];
    if(c.reservation)return {id:v.id,eligible:false,reason:'Voucher sedang dipakai pada pembayaran lain.'};
    try{
     const next=calculate(input.items,[...applied.filter(a=>a.id!==v.id),v],input,s.products),benefit=next.applied.find(a=>a.id===v.id);
     return {id:v.id,eligible:!!benefit,reason:next.rejected.find(r=>r.id===v.id)?.reason||'',packs:benefit?.packs||0,discount:benefit?.discount||0,extraDiscount:Math.max(0,pricing.total-next.total),shipping:shippingType(v.type)};
    }catch(e){if(!(e instanceof VoucherError))throw e;return {id:v.id,eligible:false,reason:e.message};}
   });
   return {pricing,availability};
  });},
  createOrder(owner,input,lab=false){return run((s,now)=>{
   const key=text(input.key,80,'Referensi permintaan');requireValue(/^[a-zA-Z0-9_-]{8,80}$/.test(key),'KEY','Referensi tidak valid.');
   const hash=createHash('sha256').update(JSON.stringify({items:input.items,vouchers:input.vouchers||[],customer:input.customer,method:input.method})).digest('hex');
   const old=values(s.orders).find(o=>o.owner===owner&&o.key===key);if(old){requireValue(old.requestHash===hash,'REPLAY','Referensi sudah dipakai untuk pesanan berbeda.',409);return {order:{...old,owner:undefined}};}
   requireValue(['QRIS','COD'].includes(input.method),'PAYMENT','Metode pembayaran tidak valid.');
   const data=input.customer||{};const customer={customerName:text(data.customerName,80,'Nama'),customerPhone:text(data.customerPhone,24,'Nomor HP'),pickup:data.pickup,address:data.pickup==='pickup'?'-':text(data.address,400,'Alamat'),note:String(data.note||'-').slice(0,400),region:String(data.region||'').trim().slice(0,80)};
   requireValue(/^\+?[\d\s-]{8,24}$/.test(customer.customerPhone)&&customer.customerPhone.replace(/\D/g,'').length>=8&&customer.customerPhone.replace(/\D/g,'').length<=15,'PHONE','Nomor HP tidak valid.');requireValue(['delivery','pickup'].includes(customer.pickup),'PICKUP','Pengambilan tidak valid.');
   requireValue(Array.isArray(input.vouchers||[])&&(input.vouchers||[]).length<=3,'STACK','Maksimal tiga voucher.');
   const cs=(input.vouchers||[]).map(id=>{const c=own(s,owner,id,now);requireValue(!c.reservation,'RESERVED','Voucher sedang dipakai pada pembayaran lain.',409);return c;});
   const pricing=calculate(input.items,cs.map(c=>s.issuances[c.issuanceId]),customer,s.products);
   requireValue(input.expectedSubtotal===undefined||input.expectedSubtotal===pricing.subtotal,'REQUOTE','Harga produk berubah. Muat ulang katalog dan periksa total pesanan.',409);
   requireValue(!pricing.rejected.length,'REQUOTE',pricing.rejected.map(r=>r.reason).join(' '),409);
   const id=uuid(),reference='DB-'+id.replaceAll('-','').slice(0,lab?16:8).toUpperCase();
   const o={id,key,requestHash:hash,owner,reference,createdAt:now,expiresAt:now+300000,method:input.method,customer,pricing,claimIds:cs.filter(c=>pricing.applied.some(v=>v.id===c.issuanceId)).map(c=>c.id),status:input.method==='QRIS'?'reserved':'ready',confirmedAt:null,message:null};s.orders[id]=o;
   if(input.method==='QRIS')for(const claimId of o.claimIds)s.claims[claimId].reservation=id;
   log(s,now,'Pesanan dibuat',{orderId:id});return {order:{...o,owner:undefined}};
  });},
  order(owner,id){return run((s)=>{const o=s.orders[id];requireValue(o&&o.owner===owner,'ORDER','Pesanan tidak ditemukan.',404);return {order:{...o,owner:undefined}};});},
  cancel(owner,id){return run((s,now)=>{const o=s.orders[id];requireValue(o&&o.owner===owner,'ORDER','Pesanan tidak ditemukan.',404);if(['reserved','ready'].includes(o.status)){o.status='cancelled';for(const cid of o.claimIds)if(s.claims[cid].reservation===id)s.claims[cid].reservation=null;log(s,now,'Pembayaran dibatalkan',{orderId:id});}return {order:{...o,owner:undefined}};});},
  confirm(owner,id,proof='',lab=false){return run((s,now)=>{
   const o=s.orders[id];requireValue(o&&o.owner===owner,'ORDER','Pesanan tidak ditemukan.',404);if(o.status==='confirmed')return {order:{...o,owner:undefined}};
   requireValue(o.status===(o.method==='QRIS'?'reserved':'ready'),'HOLD','Waktu pembayaran habis atau pesanan dibatalkan. Periksa ulang pesanan.',409);
   if(o.method==='QRIS')requireValue(o.expiresAt>now,'HOLD','Waktu pembayaran habis.',409);
   for(const cid of o.claimIds){const c=s.claims[cid];requireValue(!c.usedAt&&(o.method==='QRIS'?c.reservation===id:c.expiresAt>now&&!c.reservation),'CONFLICT','Voucher tidak dapat dipakai pada pesanan ini.',409);}
   const proofUrl=String(proof);requireValue(!proofUrl||/^Bukti pembayaran: https?:\/\/[^\s]+\/proof\/[a-f0-9]{48}$/.test(proofUrl)||proofUrl==='Bukti pembayaran: Mohon lampirkan foto langsung di chat ini.','PROOF','Tautan bukti tidak valid.');
   for(const cid of o.claimIds){const c=s.claims[cid];c.usedAt=now;c.reservation=null;c.orderId=id;log(s,now,'Voucher terpakai',{claimId:cid,issuanceId:c.issuanceId,orderId:id});}
   if(proofUrl.startsWith('Bukti pembayaran: http'))o.proofId=proofUrl.slice(-48);
   if(lab){o.fulfillment='received';o.paymentStatus=o.method==='QRIS'?'review':'unpaid';}
   o.status='confirmed';o.confirmedAt=now;o.message=buildWhatsApp(o,proofUrl);log(s,now,'Pesanan dikonfirmasi',{orderId:id});return {order:{...o,owner:undefined}};
  });},
  labOrders(input){return run(s=>listOperationalOrders(s,input));},
  labOrderChange(input){return run((s,now)=>changeOrder(s,input,now));},
  labCatalog(){return run(s=>({products:catalog.products.map(p=>({...p,...s.products[p.id]}))}));},
  labProduct(input){return run((s,now)=>{
   const p=catalog.products.find(p=>p.id===input.id);
   requireValue(p,'PRODUCT','Produk tidak dikenal.',404);
   const before=s.products[p.id];
   requireValue((before?.revision||0)===input.revision,'PRODUCT_CHANGED','Produk sudah diperbarui. Muat ulang daftar.',409);
   const price=input.price===null?null:integer(input.price,1,100000000,'Harga produk');
   requireValue(typeof input.available==='boolean','PRODUCT','Status ketersediaan tidak valid.');
   requireValue(!input.available||price!==null,'PRODUCT','Produk tersedia harus memiliki harga.');
   const variants=input.variants;
   requireValue(variants===undefined||(Array.isArray(variants)&&variants.length<=30),'PRODUCT','Varian tidak valid.');
   const cleaned=variants?.map(value=>text(value,60,'Varian'));
   requireValue(!cleaned||new Set(cleaned.map(value=>value.toLowerCase())).size===cleaned.length,'PRODUCT','Varian tidak boleh duplikat.');
   s.products[p.id]={price,available:input.available,variants:cleaned?.length?cleaned:null,revision:(before?.revision||0)+1};
   log(s,now,'Katalog diubah',{productId:p.id});
   return {product:{...p,...s.products[p.id]}};
  });},
  cleanupHistory(){return run((s,now,maintenance)=>maintenance);},
  admin(){return run((s,now)=>({historyRetentionMs:ADMIN_HISTORY_RETENTION_MS,issuances:values(s.issuances).map(v=>({...v,waitingClaims:waitingGifts(s,now,v.id).length,closedAt:Math.min(v.end,!v.enabled?(v.stoppedAt||v.archivedAt):Infinity)})),drafts:values(s.drafts),campaigns:values(s.campaigns),claims:values(s.claims).map(c=>({...c,owner:undefined})),orders:values(s.orders).map(o=>({...o,owner:undefined,customer:undefined,message:undefined})),audit:values(s.audit).sort((a,b)=>a.at-b.at).slice(-500)}));},
  preview(input){return run((s,now)=>{const v=definition(input,now);return {preview:previewDefinition(v,s.products)};});},
  draft(input){return run((s,now)=>{const v=definition(input,now);requireValue(!values(s.issuances).some(x=>x.sourceDraftId===v.id),'DRAFT','Rancangan ini sudah diterbitkan. Buat rancangan baru.',409);s.drafts[v.id]=v;return {draft:v};});},
  removeDraft(id){return run(s=>{delete s.drafts[id];return {};});},
  archive(id){return run((s,now)=>{
   const v=typeof id==='string'&&Object.hasOwn(s.issuances,id)?s.issuances[id]:null;requireValue(v,'INVALID','Voucher tidak ditemukan.',404);
   if(!v.archivedAt){v.enabled=false;v.stoppedAt||=now;v.archivedAt=now;log(s,now,'Voucher diarsipkan',{issuanceId:id,code:v.code});}
   return {voucher:v};
  });},
  generate(ids,key){return run((s,now)=>{
   text(key,80,'Referensi generate');const previous=values(s.batches).find(b=>b.key===key);if(previous)return {issuances:previous.ids.map(id=>s.issuances[id])};
   requireValue(Array.isArray(ids)&&ids.length>0&&ids.length<=100&&new Set(ids).size===ids.length,'DRAFT','Rancangan tidak valid.');const output=[];
   for(const id of ids){const d=s.drafts[id];if(!d){const issued=values(s.issuances).filter(v=>v.sourceDraftId===id);requireValue(issued.length,'DRAFT','Rancangan tidak ditemukan.');output.push(...issued);continue;}definition(d,now);
    for(let i=0;i<d.codeCount;i++){
     const code=d.codeMode==='manual'?d.code:'BP-'+randomUUID().replaceAll('-','').slice(0,14).toUpperCase();
     // Code reuse is allowed only after old distribution closes. Existing claims keep old IDs.
     requireValue(!values(s.issuances).some(v=>v.code===code&&v.enabled&&v.end>now&&v.claimed<v.quota),'CODE_CONFLICT','Kode masih menerima klaim. Hentikan penerbitan lama dahulu.',409);
     const v={...d,id:uuid(),sourceDraftId:d.id,code,claimed:0,createdAt:now,...(!d.enabled?{stoppedAt:now}:{})};s.issuances[v.id]=v;output.push(v);log(s,now,'Voucher diterbitkan',{issuanceId:v.id,code});
    }delete s.drafts[id];
   }const batchId=uuid();s.batches[batchId]={id:batchId,key,ids:output.map(v=>v.id)};return {issuances:output};
  });},
  update(id,{enabled,quota}){return run((s,now)=>{const v=s.issuances[id];requireValue(v,'INVALID','Voucher tidak ditemukan.',404);requireValue(!v.archivedAt,'ARCHIVED','Voucher sudah diarsipkan. Buat penerbitan baru untuk memakai kode ini kembali.',409);if(quota!==undefined){integer(quota,v.claimed,10000,'Kuota');requireValue(quota>=v.claimed+waitingGifts(s,now,v.id).length,'CONFIG','Kuota tidak boleh lebih kecil dari jumlah klaim dan hadiah yang menunggu klaim.');if(v.enabled&&quota>v.claimed)requireValue(!values(s.issuances).some(x=>x.id!==id&&x.code===v.code&&x.enabled&&x.end>now&&x.claimed<x.quota),'CODE_CONFLICT','Kode sudah diterbitkan ulang.',409);v.quota=quota;}if(enabled!==undefined){requireValue(typeof enabled==='boolean','INPUT','Status tidak valid.');if(enabled)requireValue(!values(s.issuances).some(x=>x.id!==id&&x.code===v.code&&x.enabled&&x.end>now&&x.claimed<x.quota),'CODE_CONFLICT','Kode sudah diterbitkan ulang.',409);v.enabled=enabled;if(enabled)delete v.stoppedAt;else v.stoppedAt||=now;}log(s,now,'Distribusi diubah',{issuanceId:id,enabled:v.enabled});return {voucher:v};});},
  generateCampaign(input,campaignInput,key){return run(async(s,now)=>{
   text(key,80,'Referensi generate');
   const fingerprint=createHash('sha256').update(JSON.stringify({voucher:input,campaign:campaignInput})).digest('hex');
   const previous=values(s.batches).find(b=>b.key===key);
   if(previous){requireValue(previous.campaignId&&previous.fingerprint===fingerprint,'BATCH','Referensi generate sudah digunakan untuk rancangan berbeda.',409);return {issuances:previous.ids.map(id=>s.issuances[id]),campaign:s.campaigns[previous.campaignId]};}
   requireValue(input&&campaignInput&&typeof campaignInput==='object','CONFIG','Isi voucher dan kampanye terlebih dahulu.');
   const voucher=definition({...input,id:undefined,public:false},now);
   requireValue(voucher.codeCount<=30,'CONFIG','Maksimal 30 kode dalam satu kampanye hadiah.');
   requireValue(voucher.enabled,'CONFIG','Voucher hadiah baru harus menerima klaim.');
   // All three operations share this transaction; any failure rolls back everything.
   const scoped=createService({transaction:fn=>fn(s,now)},{clock:()=>now,draw});
   const {draft}=await scoped.draft(voucher);
   const {issuances}=await scoped.generate([draft.id],key);
   const {campaign}=await scoped.campaign({...campaignInput,id:undefined,pool:issuances.map(v=>v.id)});
   const batch=values(s.batches).find(b=>b.key===key);batch.campaignId=campaign.id;batch.fingerprint=fingerprint;
   return {issuances,campaign};
  });},
  campaign(input){return run((s,now)=>{
   requireValue(input.description===undefined||typeof input.description==='string','CAMPAIGN','Caption kampanye harus berupa teks.');
   const description=(input.description||'').trim();requireValue(description.length<=300,'CAMPAIGN','Caption kampanye maksimal 300 karakter.');
   const c={id:input.id||uuid(),name:text(input.name,100,'Nama kampanye'),description,pool:input.pool,start:input.start,end:input.end,periodMs:input.periodMs,quota:input.quota,minOrders:input.minOrders??0,probability:input.probability??250000,enabled:input.enabled!==false};requireValue(Array.isArray(c.pool)&&c.pool.length>0&&c.pool.length<=30&&c.pool.every(id=>s.issuances[id]),'CAMPAIGN','Pilih voucher hadiah yang tersedia.');integer(c.minOrders,0,1000,'Minimal pesanan sebelumnya');integer(c.quota,1,10000,'Kuota hadiah');integer(c.periodMs,3600000,365*86400000,'Periode');integer(c.probability,0,1000000,'Peluang');requireValue(Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.end>c.start,'CAMPAIGN','Tanggal kampanye tidak valid.');if(c.id in s.campaigns)requireValue(values(s.attempts).every(a=>a.campaignId!==c.id),'CAMPAIGN','Kampanye yang sudah berjalan harus dibuat sebagai kampanye baru.',409);s.campaigns[c.id]=c;return {campaign:c};});},
  draw(owner,id){return run((s,now)=>{const c=s.campaigns[id];requireValue(c&&c.enabled&&c.start<=now&&c.end>now,'CAMPAIGN','Kampanye tidak tersedia.',404);requireValue(values(s.orders).filter(o=>o.owner===owner&&o.status==='confirmed').length>=c.minOrders,'ELIGIBILITY','Belum memenuhi syarat pesanan untuk kampanye ini.',409);const period=String(Math.floor((now-c.start)/c.periodMs));const old=values(s.attempts).find(a=>a.owner===owner&&a.campaignId===id&&a.period===period);if(old)return {attempt:{...old,owner:undefined},offer:giftOffer(s,old,now),repeated:true};
   const wins=values(s.attempts).filter(a=>a.campaignId===id&&a.period===period&&(a.issuanceId||a.claimId)).length;
   const pool=c.pool.map(id=>s.issuances[id]).filter(v=>v.enabled&&v.start<=now&&v.end>now&&v.claimed+waitingGifts(s,now,v.id).length<v.quota&&!values(s.claims).some(x=>x.owner===owner&&x.issuanceId===v.id)&&!waitingGifts(s,now,v.id).some(a=>a.owner===owner));
   const a={id:uuid(),owner,campaignId:id,period,at:now,claimId:null};
   if(wins<c.quota&&pool.length&&draw()<c.probability){const v=pool[randomInt(pool.length)];a.issuanceId=v.id;a.offerExpiresAt=v.end;log(s,now,'Hadiah menunggu klaim',{issuanceId:v.id,attemptId:a.id});}
   s.attempts[a.id]=a;return {attempt:{...a,owner:undefined},offer:giftOffer(s,a,now),repeated:false};});}
 };
}
