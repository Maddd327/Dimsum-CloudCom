import catalogData from './catalog.json' with {type:'json'};
export const catalog=catalogData;
const productMap=new Map(catalog.products.map(p=>[p.id,p]));
export class VoucherError extends Error { constructor(code,message,status=400){super(message);this.code=code;this.status=status;} }
export function requireValue(ok,code,message,status=400){if(!ok)throw new VoucherError(code,message,status);}
export const shippingType=type=>['shipping','shipping-cap'].includes(type);
export function normalizeCart(cart,overrides){
 requireValue(Array.isArray(cart)&&cart.length>0&&cart.length<=100,'CART','Keranjang tidak valid.');
 const seen=new Set();let total=0;
 return cart.map(row=>{
  const source=productMap.get(row?.id);
  const p=source&&overrides?.[source.id]?{...source,...overrides[source.id]}:source;
  requireValue(p&&p.available!==false&&Number.isInteger(p.price)&&p.price>0,'PRODUCT','Produk belum tersedia.');
  requireValue(Number.isInteger(row.qty)&&row.qty>=1&&row.qty<=99,'QUANTITY','Jumlah pack harus 1–99.');
  requireValue(p.variants?p.variants.includes(row.variant):row.variant===undefined,'VARIANT','Pilihan rasa tidak valid.');
  const key=p.id+':'+(row.variant||''); requireValue(!seen.has(key),'CART','Produk duplikat.'); seen.add(key);total+=row.qty;
  requireValue(total<=1000,'QUANTITY','Maksimal 1.000 pack per pesanan.');
  return {id:p.id,qty:row.qty,...(row.variant?{variant:row.variant}:{}),name:p.name+(row.variant?' — '+row.variant:''),basePrice:p.price};
 });
}
export const matches=(v,p)=>v.scope==='all'||(v.scope==='siomay'&&p.name.startsWith('Siomay'))||(v.products||[]).includes(p.id);
export function eligibility(v,items,context={}){
 const packs=items.reduce((n,p)=>n+p.qty,0),eligible=items.filter(p=>matches(v,p));
 if(packs<v.minPacks)return 'Minimal '+v.minPacks+' pack pesanan.';
 if(v.maxOrderPacks&&packs>v.maxOrderPacks)return 'Maksimal '+v.maxOrderPacks+' pack pesanan.';
 if(v.reseller==='exclude'&&packs>=5)return 'Voucher khusus pesanan di bawah 5 pack.';
 if(!shippingType(v.type)&&!eligible.length)return 'Produk yang berlaku belum ada di keranjang.';
 const value=eligible.reduce((n,p)=>n+p.basePrice*p.qty,0);
 if(value<v.minSpend)return 'Minimal belanja produk yang berlaku belum terpenuhi.';
 if(shippingType(v.type)){
  if(context.pickup!=='delivery')return 'Voucher ongkir hanya untuk delivery.';
  if(!v.regions.some(region=>region.toLocaleLowerCase('id-ID')===String(context.region||'').trim().toLocaleLowerCase('id-ID')))return 'Wilayah pengiriman tidak sesuai voucher.';
 }
 return '';
}
export function calculate(cart,vouchers=[],context={},overrides){
 const items=normalizeCart(cart,overrides),packCount=items.reduce((n,p)=>n+p.qty,0),subtotal=items.reduce((n,p)=>n+p.basePrice*p.qty,0);
 requireValue(new Set(vouchers.map(v=>v.id)).size===vouchers.length,'STACK','Voucher duplikat.');
 requireValue(vouchers.filter(v=>!shippingType(v.type)).length<=2&&vouchers.filter(v=>shippingType(v.type)).length<=1,'STACK','Maksimal 2 voucher produk dan 1 ongkir.');
 const packs=items.flatMap((item,line)=>Array.from({length:item.qty},(_,unit)=>({id:item.id,line,unit,price:item.basePrice,reseller:packCount>=5?catalog.reseller.discountOverrides[item.id]??3000:0})));
 const rejected=[],valid=vouchers.filter(v=>{const reason=eligibility(v,items,context);if(reason)rejected.push({id:v.id,reason});return !reason;});
 const products=valid.filter(v=>!shippingType(v.type));
 function plan(v,allowed,usedAmount=0,usedPacks=0){
  let amountBudget=(v.maxDiscount??Number.MAX_SAFE_INTEGER)-usedAmount,orderBudget=v.type==='subtotal'?v.amount-usedAmount:Number.MAX_SAFE_INTEGER,count=usedPacks;
  const allocations=new Map();
  for(const [i,p] of packs.entries()){
   if(!allowed.has(p.id)||count>=v.maxPacks)continue;
   let raw=v.type==='percent'?Math.floor(p.price*v.amount/100):v.type==='subtotal'?orderBudget:v.amount;
   const discount=Math.min(p.price,raw,amountBudget,orderBudget);
   if(discount<=p.reseller||discount<=0)continue;
   allocations.set(i,discount);count++;amountBudget-=discount;orderBudget-=discount;
  }
  return allocations;
 }

 const winners=new Map();
 for(const item of items){
  const scores=products.filter(v=>matches(v,item)).map(v=>({v,score:Math.max(0,...[...plan(v,new Set([item.id]))].map(([i,d])=>d-packs[i].reseller))})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.v.id.localeCompare(b.v.id));
  if(scores.length)winners.set(item.id,scores[0].v.id);
 }
 const applied=[];let voucherDiscount=0,resellerDiscount=0;
 const packDiscount=new Map();
 function allocate(v,allocations){
  const lines=[];let amount=0;
  for(const [i,discount]of allocations){packDiscount.set(i,discount);amount+=discount;const p=packs[i];let line=lines.find(l=>l.line===p.line&&l.perPack===discount);if(!line){line={line:p.line,id:p.id,name:items[p.line].name,qty:0,perPack:discount,discount:0};lines.push(line);}line.qty++;line.discount+=discount;}
  if(amount>0){voucherDiscount+=amount;const previous=applied.find(x=>x.id===v.id);if(previous){previous.discount+=amount;previous.packs+=lines.reduce((n,l)=>n+l.qty,0);previous.lines.push(...lines);}else applied.push({id:v.id,code:v.code,type:v.type,discount:amount,packs:lines.reduce((n,l)=>n+l.qty,0),lines});}
 }
 for(const v of products){
  allocate(v,plan(v,new Set([...winners].filter(([,id])=>id===v.id).map(([sku])=>sku))));
 }
 // A stronger broad voucher may exhaust its global pack/cash cap on another SKU.
 // An entirely uncovered SKU can then use the next eligible voucher; a partially
 // covered SKU stays locked to its original voucher and cannot stack on spare packs.
 for(const item of items){
  if(packs.some((p,i)=>p.id===item.id&&packDiscount.has(i)))continue;
  const candidates=products.filter(v=>matches(v,item)).map(v=>{const used=applied.find(x=>x.id===v.id),allocations=plan(v,new Set([item.id]),used?.discount||0,used?.packs||0);return {v,allocations,score:Math.max(0,...[...allocations].map(([i,d])=>d-packs[i].reseller))};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.v.id.localeCompare(b.v.id));
  if(candidates.length)allocate(candidates[0].v,candidates[0].allocations);
 }
 for(const v of products)if(!applied.some(x=>x.id===v.id))rejected.push({id:v.id,reason:'Tidak ada potongan tambahan; voucher lain atau reseller lebih menguntungkan.'});
 const resellerLines=[];
 packs.forEach((p,i)=>{if(!packDiscount.has(i)&&p.reseller){resellerDiscount+=p.reseller;let l=resellerLines.find(l=>l.line===p.line);if(!l){l={line:p.line,id:p.id,name:items[p.line].name,qty:0,perPack:p.reseller,discount:0};resellerLines.push(l);}l.qty++;l.discount+=p.reseller;}});
 const ship=valid.find(v=>shippingType(v.type));
 const shipping=ship?{id:ship.id,code:ship.code,type:ship.type,regions:ship.regions,coverage:ship.type==='shipping'?'full':ship.amount,cap:ship.maxDiscount??null,discount:null}:null;
 if(shipping)applied.push(shipping);
 const groups=new Map();for(const l of resellerLines){let g=groups.get(l.perPack);if(!g){g={packCount:0,discountPerPack:l.perPack,discount:0};groups.set(l.perPack,g);}g.packCount+=l.qty;g.discount+=l.discount;}
 return {breakdown:[...groups.values()],items,packCount,subtotal,voucherDiscount,resellerDiscount,resellerLines,discount:voucherDiscount+resellerDiscount,total:subtotal-voucherDiscount-resellerDiscount,applied,rejected,shipping};
}
export function previewDefinition(v,overrides){
 const eligible=catalog.products.map(p=>overrides?.[p.id]?{...p,...overrides[p.id]}:p)
  .filter(p=>p.available!==false&&Number.isInteger(p.price)&&p.price>0&&(!p.variants||p.variants.length)&&matches(v,p));
 if(shippingType(v.type))return {shipping:true,exposure:v.type==='shipping'&&!v.maxDiscount?null:Math.min(v.amount||Infinity,v.maxDiscount||Infinity)*v.quota*(v.codeCount||1),explanation:'Ongkir aktual dikonfirmasi terpisah. Gratis ongkir tanpa batas tidak memiliki biaya maksimum tetap.'};
 const p=eligible.sort((a,b)=>b.price-a.price)[0];if(!p)return {exposure:0,explanation:'Tidak ada produk tersedia yang memenuhi pilihan ini.'};
 // A demo must respect the same per-line and total limits as an actual checkout.
 const capacity=eligible.reduce((n,p)=>n+99*(p.variants?.length||1),0);
 const orderLimit=Math.min(v.maxOrderPacks||1000,1000,capacity,v.reseller==='exclude'?4:1000);
 const qty=Math.min(orderLimit,Math.max(v.minPacks,v.maxPacks,Math.ceil(v.minSpend/p.price))),rows=[];
 let rest=qty,discountPacks=Math.min(v.maxPacks,orderLimit),original=0;
 for(const product of eligible)for(const variant of product.variants||[undefined]){
  if(rest){const q=Math.min(rest,99);rows.push({id:product.id,qty:q,...(variant?{variant}:{})});rest-=q;}
  const covered=Math.min(discountPacks,99);original+=covered*product.price;discountPacks-=covered;
 }
 const exposure=v.minPacks>orderLimit?0:Math.min(original,v.maxDiscount??Infinity,v.type==='pack'?v.amount*Math.min(v.maxPacks,orderLimit):v.type==='percent'?Math.floor(original*v.amount/100):v.amount)*v.quota*(v.codeCount||1);
 const pricing=calculate(rows,[v],{},overrides);return {eligible:eligible.map(p=>({id:p.id,name:p.name,price:p.price})),pricing,exposure,exposureUpperBound:true};
}
