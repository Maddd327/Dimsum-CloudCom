"use strict";
(() => {
 const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v);
 const icon=n=>window.dimsumIcon(n),selectionKey='busipitVoucherSelection',orderKey='busipitVoucherCheckout';
 const requestKey=()=>typeof crypto.randomUUID==='function'?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 let apiOrigin=location.origin,wallet={claims:[],orders:[],gifts:[]},offset=0,serverNow=Date.now(),syncPoint=performance.now(),trigger,lastPricing,quoteSequence=0,walletLoading=false,availability=null,availabilityBusy=false;
 const readSelection=value=>{try{const saved=JSON.parse(value||'[]');return Array.isArray(saved)?[...new Set(saved.filter(v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)))].slice(0,3):[];}catch{return [];}};
 let selected=[];try{selected=readSelection(localStorage.getItem(selectionKey));}catch{}
 let requestController=new AbortController();
 window.addEventListener('beforeunload',()=>requestController.abort());
 window.addEventListener('pagehide',()=>requestController.abort());
 window.addEventListener('pageshow',event=>{if(event.persisted){requestController=new AbortController();startReady();}});
 async function api(action,data={}) {
  const reads=['bootstrap','public','wallet','order','session','admin','labOrders','labCatalog'];
  const request=origin=>fetch(origin+'/api/vouchers'+(reads.includes(action)?'?'+new URLSearchParams({action,...data}):''),{credentials:'include',signal:requestController.signal,...(reads.includes(action)?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})})});
  let response;
  try {
   response=await request(apiOrigin);
   if([404,405].includes(response.status)&&['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='5500'){apiOrigin=location.protocol+'//'+location.hostname+':5501';response=await request(apiOrigin);}
  } catch (cause) {
   if(cause.name==='AbortError')throw cause;
   const error=new Error('Voucher sementara tidak tersedia. Coba lagi nanti.',{cause});error.code='NETWORK';throw error;
  }
  let body;try{body=await response.json();}catch{throw Error('Layanan voucher belum tersedia.');}
  if(!response.ok){const e=new Error(body.error||'Koneksi ke server gagal. Coba lagi.');e.code=body.code;throw e;}
  if(body.now){offset=body.now-Date.now();serverNow=body.now;syncPoint=performance.now();}return body;
 }
 const save=()=>{try{localStorage.setItem(selectionKey,JSON.stringify(selected));}catch{notify('Pilihan voucher tidak dapat disimpan di browser.');}};
 function notify(message){const node=$('[data-voucher-status]');if(node){node.hidden=false;node.textContent=message;}}
 const benefit=v=>({pack:money(v.amount)+' / pack',subtotal:money(v.amount)+' belanja',percent:'Diskon '+v.amount+'%',shipping:'Gratis ongkir','shipping-cap':'Subsidi '+money(v.amount)})[v.type];
 function productLabel(v){return v.scope==='all'?'Semua produk':v.scope==='siomay'?'Seri Siomay':v.products.map(id=>window.DIMSUM_DATA.products.find(p=>p.id===id)?.name||id).join(', ');}
 function condition(v){return v.type.startsWith('shipping')?`Delivery · ${v.regions.join(', ')}`:`${productLabel(v)} · Diskon untuk ${v.maxPacks} pack`;}
 function orderLimit(v){return v.maxOrderPacks?`Pesanan ${v.minPacks===v.maxOrderPacks?'harus '+v.minPacks:v.minPacks+'–'+v.maxOrderPacks} pack total`:v.minPacks>1?`Pesanan minimal ${v.minPacks} pack total`:'';}
 function availabilityFor(id){return availability?.find(a=>a.id===id);}
 function card(c,offer=false){
  const v=offer?c:c.voucher,shipping=v.type.startsWith('shipping'),active=offer||c.status==='active'||c.status==='reserved',chosen=selected.includes(v.id),checkout=!!$('[data-checkout-form]'),check=availabilityFor(v.id);
  const unavailable=!offer&&active&&c.status!=='reserved'&&!chosen&&checkout&&(availabilityBusy||!check?.eligible);
  const reason=!offer&&checkout&&active&&!chosen?(availabilityBusy||availability===null?'Memeriksa syarat…':!check?'Voucher sudah kedaluwarsa.':!check.eligible?check.reason:''):'';
  const applied=chosen&&lastPricing?.applied.find(a=>a.id===v.id);
  return `<article class="v-ticket v-ticket--${shipping?'shipping':'product'} ${chosen?'v-ticket--chosen':''}"><div class="v-ticket__body"><span class="v-ticket-seal" aria-hidden="true">${icon(shipping?'truck':'ticket')}</span><button class="v-ticket-info" type="button" data-real-detail="${esc(offer?v.id:c.id)}" aria-haspopup="dialog"><span class="v-ticket-info__title">${esc(benefit(v))}</span><span class="v-ticket-info__condition" title="${esc(condition(v))}">${esc(condition(v))}</span>${orderLimit(v)?`<span class="v-ticket-limit">${esc(orderLimit(v))}</span>`:''}<span class="v-mini-ticket__meta"><span class="v-ticket__code" title="${esc(v.code)}">${esc(v.code)}</span><span class="v-expiry" ${!offer&&active?`data-real-expiry="${c.status==='reserved'?c.holdExpiresAt||c.expiresAt:c.expiresAt}"`:''}>${offer?'Klaim':c.status==='used'?'Terpakai':c.status==='expired'?'Kedaluwarsa':c.status==='reserved'?'Pembayaran aktif':'Aktif'}</span></span></button><div class="v-mini-ticket__actions">${offer?`<button class="button button--dark" type="button" data-real-claim="${esc(v.id)}">Klaim</button>`:active&&c.status!=='reserved'?`<button class="button button--primary" type="button" data-real-use="${esc(v.id)}" ${unavailable?'disabled data-voucher-unavailable':''}>${chosen?'Lepas':unavailable?'Belum cocok':'Pakai'}</button>`:`<button class="v-text-button" type="button" data-real-detail="${esc(c.id)}">Detail</button>`}</div></div>${reason?`<p class="v-ticket-note">${esc(reason)}</p>`:applied?`<p class="v-ticket-note v-ticket-note--applied">${shipping?'Ongkir sesuai syarat voucher':`Dipakai untuk ${applied.packs} pack · hemat ${money(applied.discount)}`}</p>`:''}</article>`;
 }
 let offers=[],campaigns=[];
 function giftContent(c,offer,claimed=false){return `<div class="v-gift-body"><h3>${esc(c?.name||'Kejutan untukmu!')}</h3>${c?.description?`<p>${esc(c.description)}</p>`:''}<p>${offer?'Hadiah ini belum diklaim. Masa aktif baru dimulai setelah kamu menekan Klaim.':claimed?'Voucher hadiah sudah masuk ke Voucher Saya.':'Belum mendapat hadiah pada periode ini. Coba pada periode berikutnya.'}</p>${offer?`<p class="v-fineprint">Klaim sebelum ${esc(new Date(offer.expiresAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}))} WIB.</p><button class="button button--primary" type="button" data-real-claim="${esc(offer.issuanceId)}" data-real-gift-expiry="${offer.expiresAt}">Klaim voucher ${icon('ticket')}</button>`:'<button class="v-outline-button" type="button" data-real-wallet>Lihat Voucher Saya</button>'}</div>`;}
 function renderHome(){const home=$('body.home-page main,body[data-page="home"] main');if(!home)return;$('.v-real-promos')?.remove();if(!offers.length&&!campaigns.length&&!wallet.gifts.length)return;const section=document.createElement('section');section.className='site-container v-real-promos';section.innerHTML=`<h2>Voucher & promo</h2><div class="v-offer-grid">${wallet.gifts.map(g=>`<article class="v-gift-offer" data-real-gift-offer="${esc(g.id)}"><h3>${esc(g.name)}</h3>${g.description?`<p>${esc(g.description)}</p>`:''}${card(g.voucher,true)}<small>Klaim sebelum ${esc(new Date(g.expiresAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}))} WIB</small></article>`).join('')}${offers.map(v=>card(v,true)).join('')}</div>${campaigns.filter(c=>!wallet.gifts.some(g=>g.campaignId===c.id)).map(c=>`<button class="v-customer-gift" type="button" data-real-gift="${esc(c.id)}">${icon('gift')}<span><strong>${esc(c.name)}</strong>${c.description?`<small>${esc(c.description)}</small>`:''}<small>Satu kesempatan setiap periode</small></span></button>`).join('')}`;home.querySelector('.hero')?.after(section);}

 function close(){document.querySelectorAll('[data-real-dialog][open]').forEach(d=>d.close());}
 function open(id){if(!document.activeElement?.closest('dialog'))trigger=document.activeElement;close();const dialog=$('#'+id);dialog.showModal();const title=dialog.querySelector('h2');title.tabIndex=-1;title.focus({preventScroll:true});}
 function updateWallet(result){wallet={claims:result.claims,orders:result.orders,gifts:result.gifts||[]};const available=new Set(wallet.claims.filter(c=>['active','reserved'].includes(c.status)).map(c=>c.issuanceId));selected=selected.filter(id=>available.has(id));save();renderWallet();renderHistory();renderHome();return wallet;}
 let walletRequest;
 async function refreshWallet(){if(!walletRequest)walletRequest=api('wallet').then(updateWallet).finally(()=>{walletRequest=null;});return walletRequest;}
 function walletBusy(busy){walletLoading=busy;const list=$('[data-real-wallet-list]');list?.setAttribute('aria-busy',String(busy));document.querySelectorAll('[data-real-wallet-list] button, [data-real-code] button').forEach(button=>button.disabled=busy||button.hasAttribute('data-voucher-unavailable'));}
 function renderWallet(){const list=$('[data-real-wallet-list]');if(!list)return;const filtered=wallet.claims.filter(c=>['active','reserved'].includes(c.status));list.innerHTML=filtered.map(c=>card(c)).join('')||'<p class="v-wallet-help">Belum ada voucher aktif.</p>';
 $('[data-real-active]').textContent=filtered.length+' aktif';walletBusy(walletLoading);tick();}
 function renderHistory(){const list=$('[data-voucher-history]');if(!list)return;list.innerHTML=wallet.claims.filter(c=>['used','expired'].includes(c.status)).reverse().map(c=>card(c)).join('')||'<p class="v-wallet-help">Belum ada riwayat voucher.</p>';
 $('[data-voucher-order-history]').innerHTML=wallet.orders.slice().reverse().map(o=>`<article class="v-history-order"><strong>${esc(o.reference)}</strong><small>${esc(new Date(o.confirmedAt).toLocaleString('id-ID'))}</small><p>${o.pricing.applied.map(v=>esc(v.code)).join(' · ')||'Tanpa voucher'} · Total produk ${money(o.pricing.total)}</p>${o.fulfillment||o.paymentStatus?`<p>${esc(({received:'Diterima',processing:'Diproses',ready:'Siap diambil atau dikirim',completed:'Selesai',cancelled:'Dibatalkan'})[o.fulfillment||'received'])} · ${esc(({review:'Pembayaran menunggu verifikasi',verified:'Pembayaran tercatat',rejected:'Bukti perlu diperiksa ulang',unpaid:'Belum dibayar'})[o.paymentStatus||(o.method==='QRIS'?'review':'unpaid')])}</p>`:''}<button class="v-outline-button" type="button" data-real-reopen="${esc(o.id)}">Buka ulang WhatsApp ${icon('arrow-right')}</button></article>`).join('')||'<p class="v-wallet-help">Belum ada pesanan.</p>';}
 function tick(){
  const now=serverNow+performance.now()-syncPoint;let changed=false;
  document.querySelectorAll('[data-real-gift-expiry]').forEach(button=>{if(Number(button.dataset.realGiftExpiry)<=now){button.disabled=true;button.textContent='Waktu klaim habis';}});
  const gifts=wallet.gifts.filter(g=>g.expiresAt>now);if(gifts.length!==wallet.gifts.length){wallet.gifts=gifts;renderHome();}
  for(const c of wallet.claims){
   if(c.status==='active'&&c.expiresAt<=now){c.status='expired';changed=true;}
   // A QRIS reservation protects the owned voucher until the hold deadline.
   else if(c.status==='reserved'&&c.holdExpiresAt&&c.holdExpiresAt<=now){c.status=c.expiresAt<=now?'expired':'active';c.reservation=null;changed=true;}
  }
  if(changed){const active=new Set(wallet.claims.filter(c=>['active','reserved'].includes(c.status)).map(c=>c.issuanceId));selected=selected.filter(id=>active.has(id));save();availability=null;renderWallet();renderHistory();checkoutHint();if($('[data-cart-summary]'))void quote();return;}
  document.querySelectorAll('[data-real-expiry]').forEach(el=>{const left=Math.max(0,Number(el.dataset.realExpiry)-now),seconds=Math.floor(left/1000);el.textContent=left?`${String(Math.floor(seconds/3600)).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:'Kedaluwarsa';});
 }
 function context(){const f=$('[data-checkout-form]');return {pickup:f?.querySelector('[name="pickup"]:checked')?.value||'delivery',region:f?.elements.region?.value||''};}
 function checkoutHint(){const hint=$('[data-voucher-match]');if(!hint)return;const matches=availabilityBusy?[]:(availability||[]).filter(a=>a.eligible&&!selected.includes(a.id));hint.hidden=!matches.length;const best=Math.max(0,...matches.map(a=>a.extraDiscount||0));hint.innerHTML=`${icon('ticket')}<span><strong>Ada voucher yang cocok!</strong><small>${best?'Pakai voucher, hemat hingga '+money(best)+'.':'Voucher ongkir bisa dipakai untuk pengiriman ini.'}</small></span>${icon('chevron')}`;}
 async function quote(options={}){if(!window.BusipitApp||!$('[data-cart-summary]'))return;const seq=++quoteSequence;const quoteContext=context();const items=window.BusipitApp.readCart();if(!items.length){availability=[];availabilityBusy=false;renderWallet();checkoutHint();return true;}availabilityBusy=true;renderWallet();checkoutHint();try{const result=await api('quote',{items,vouchers:selected,includeAvailability:true,includeWallet:options.includeWallet===true,...quoteContext});if(seq!==quoteSequence)return;if(result.claims)updateWallet(result);lastPricing=result.pricing;availability=result.availability||[];
  const rejected=new Set(lastPricing.rejected.filter(r=>quoteContext.region||!r.reason.includes('Wilayah')).map(r=>r.id));if(rejected.size){selected=selected.filter(id=>!rejected.has(id));save();notify(lastPricing.rejected.map(r=>r.reason).join(' '));}
  const notice=$('[data-checkout-voucher-notice]');if(notice){notice.hidden=!lastPricing.rejected.length;notice.textContent=lastPricing.rejected.map(r=>r.reason).join(' ');}
  $('[data-cart-total]').textContent=money(lastPricing.total);renderPricing($('[data-cart-reseller-summary]'),lastPricing);return true;
 }catch(e){if(seq!==quoteSequence)return;lastPricing=null;availability=null;notify(e.message);return false;}finally{if(seq===quoteSequence){availabilityBusy=false;renderWallet();checkoutHint();}}}
 function renderPricing(node,p){if(!node)return;if(!p.voucherDiscount&&!p.shipping&&window.BusipitApp?.renderResellerSummary){window.BusipitApp.renderResellerSummary(node,p);return;}node.hidden=p.discount===0&&!p.shipping;node.innerHTML=`<div class="reseller-summary"><div class="reseller-summary__subtotal"><span>Subtotal harga normal</span><strong>${money(p.subtotal)}</strong></div>${p.resellerDiscount?`<div class="reseller-discount"><div class="reseller-discount__heading"><span class="reseller-discount__badge">${icon('tag')}Diskon reseller</span><strong>−${money(p.resellerDiscount)}</strong></div>${p.resellerLines.map(l=>`<p class="reseller-discount__note">${esc(l.name)} · ${l.qty} pack × ${money(l.perPack)}</p>`).join('')}</div>`:''}${p.applied.filter(v=>!v.type.startsWith('shipping')).map(v=>`<div class="reseller-discount"><div class="reseller-discount__heading"><span class="reseller-discount__badge">${icon('ticket')}${esc(v.code)}</span><strong>−${money(v.discount)}</strong></div>${v.lines.map(l=>`<p class="reseller-discount__note">${esc(l.name)} · Voucher berlaku untuk ${l.qty} pack × ${money(l.perPack)}</p>`).join('')}</div>`).join('')}${p.shipping?`<p class="reseller-discount__note">${esc(p.shipping.code)} · ${p.shipping.coverage==='full'?'Gratis ongkir':'Subsidi '+money(p.shipping.coverage)}; ongkir dikonfirmasi penjual.</p>`:''}</div>`;}
 async function createOrder(order){await ensureReady();const customer={...order,region:$('[data-checkout-form]')?.elements.region?.value||''};const payload={items:order.items.map(({id,qty,variant})=>({id,qty,...(variant?{variant}:{})})),vouchers:selected,method:order.payment,customer:{customerName:customer.customerName,customerPhone:customer.customerPhone,pickup:customer.pickup,address:customer.address,note:customer.note,region:customer.region}};
  if(window.BUSIPIT_LAB)payload.expectedSubtotal=order.items.reduce((total,item)=>total+item.basePrice*item.qty,0);
  const fingerprint=JSON.stringify(payload);let pending;try{pending=JSON.parse(localStorage.getItem(orderKey)||'null');}catch{}
  const recent=pending?.fingerprint===fingerprint&&(!pending.completedAt||Date.now()-pending.completedAt<1500);
  const key=recent?pending.key:requestKey();try{localStorage.setItem(orderKey,JSON.stringify({key,fingerprint,...(recent&&pending.completedAt?{completedAt:pending.completedAt}:{})}));}catch{throw Error('Aktifkan penyimpanan browser sebelum memesan.');}
  const result=await api('createOrder',{...payload,key});order.serverOrderId=result.order.id;order.serverPricing=result.order.pricing;order.reference=result.order.reference;
  if(['expired','cancelled'].includes(result.order.status)){localStorage.removeItem(orderKey);throw Error('Pembayaran sebelumnya selesai waktunya. Periksa nominal lalu tekan bayar lagi.');}return result.order;
 }
 function whatsApp(o){const url='https://wa.me/'+window.DIMSUM_DATA.brand.whatsapp+'?text='+encodeURIComponent(o.message);const w=window.open(url,'_blank');if(w)w.opener=null;else location.href=url;}
 let ready,readyFailed=false,initialize=()=>api('session');
 function startReady(){readyFailed=false;const pending=initialize();ready=pending;pending.catch(()=>{if(ready===pending)readyFailed=true;});return pending;}
 function ensureReady(){return readyFailed?startReady():ready;}
 window.BusipitVouchers={api,requestKey,createOrder,renderPricing,quote,notify,whatsApp,get ready(){return ensureReady();}, now(){return serverNow+performance.now()-syncPoint;},async loadOrder(order){await ensureReady();let server;if(!order.serverOrderId)server=await createOrder(order);else server=(await api('order',{id:order.serverOrderId})).order;order.serverOrderId=server.id;order.serverPricing=server.pricing;order.reference=server.reference;return server;},async confirm(order,proof=''){await ensureReady();const confirmed=(await api('confirm',{id:order.serverOrderId,proof:proof.match(/https?:\/\/[^\s]+\/proof\/[a-f0-9]{48}/)?'Bukti pembayaran: '+proof.match(/https?:\/\/[^\s]+\/proof\/[a-f0-9]{48}/)[0]:proof.includes('Mohon lampirkan')?'Bukti pembayaran: Mohon lampirkan foto langsung di chat ini.':''})).order;try{const pending=JSON.parse(localStorage.getItem(orderKey));if(pending?.key===confirmed.key){pending.completedAt||=Date.now();localStorage.setItem(orderKey,JSON.stringify(pending));}}catch{}return confirmed;}};
 if (document.body.hasAttribute('data-voucher-live-admin')) { initialize=()=>api('session',{includeAdmin:'true'});startReady();return; }
 document.addEventListener('DOMContentLoaded',()=>{
  document.body.dataset.voucherPreview='customer';
  document.body.insertAdjacentHTML('beforeend',`<dialog class="v-dialog" id="real-wallet" data-real-dialog aria-labelledby="real-wallet-title"><header class="v-dialog__head"><div><h2 id="real-wallet-title">Voucher Saya</h2><p>Pilih voucher untuk pesananmu</p></div><button class="v-close" type="button" data-real-close aria-label="Tutup voucher">${icon('close')}</button></header><div class="v-dialog__body"><div class="v-wallet-caption"><span>Voucher siap dipilih</span><strong data-real-active>0 aktif</strong></div><p data-voucher-status role="status" aria-live="polite" hidden></p><form class="v-code-form" data-real-code><label for="real-code">Kode voucher</label><input id="real-code" placeholder="Kode voucher" maxlength="30" autocomplete="off" required><button class="button button--dark" type="submit">Cek kode</button></form><div class="v-wallet-list" data-real-wallet-list></div></div></dialog><dialog class="v-dialog" id="real-detail" data-real-dialog aria-labelledby="real-detail-title"><header class="v-dialog__head"><h2 id="real-detail-title">Detail voucher</h2><button class="v-close" type="button" data-real-close aria-label="Tutup detail">${icon('close')}</button></header><div class="v-dialog__body" data-real-details></div></dialog>`);
  const nav=$('.nav-actions');if(nav)nav.insertAdjacentHTML('beforeend',`<button class="v-wallet-button" type="button" data-real-wallet>${icon('ticket')}Voucher Saya</button>`);
  const footer=$('.site-footer .footer-links');if(footer)footer.insertAdjacentHTML('beforeend','<a href="riwayat-voucher.html">Riwayat voucher & pesanan</a>');
  const f=$('[data-checkout-form]');if(f){const method=f.querySelector('[data-payment-method]');method.closest('.form-field').insertAdjacentHTML('beforebegin',`<div class="form-field"><label for="voucher-region">Kota/wilayah pengiriman</label><input id="voucher-region" name="region" placeholder="Contoh: Gresik, Surabaya" maxlength="80" autocomplete="address-level2"><small>Untuk mencocokkan syarat voucher ongkir.</small></div><button class="v-checkout-voucher" type="button" data-real-wallet>${icon('ticket')}Pilih voucher<span>${icon('chevron')}</span></button><button class="v-voucher-match" type="button" data-real-wallet data-voucher-match hidden></button><p class="v-checkout-voucher-notice" data-checkout-voucher-notice role="status" aria-live="polite" hidden></p>`);f.addEventListener('change',event=>{if(['region','pickup'].includes(event.target.name))quote();});let timer;f.addEventListener('input',event=>{if(event.target.name!=='region')return;quoteSequence++;clearTimeout(timer);timer=setTimeout(quote,250);});}
  document.querySelectorAll('[data-real-dialog]').forEach(d=>d.addEventListener('close',()=>{if(!document.querySelector('[data-real-dialog][open]'))trigger?.focus({preventScroll:true});}));
  $('[data-real-code]').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await ensureReady();const result=await api('check',{code:$('#real-code').value});$('[data-real-details]').innerHTML=card(result.voucher,true)+terms(result.voucher);open('real-detail');}catch(e){notify(e.message);}finally{b.disabled=false;}});
  document.addEventListener('click',async e=>{const b=e.target.closest('button,a');if(!b||b.disabled)return;
   if(b.hasAttribute('data-real-close'))b.closest('dialog').close();
   if(b.hasAttribute('data-real-wallet')){open('real-wallet');renderWallet();walletBusy(true);notify('Memperbarui voucher…');try{await ensureReady();const priced=f&&window.BusipitApp.readCart().length?await quote({includeWallet:true}):(await refreshWallet(),true);if(priced)$('[data-voucher-status]').hidden=true;}catch(e){notify(e.message);}finally{walletBusy(false);}}
   if(b.dataset.realDetail){const c=wallet.claims.find(c=>c.id===b.dataset.realDetail),gift=wallet.gifts.find(g=>g.issuanceId===b.dataset.realDetail),v=c?.voucher||gift?.voucher||offers.find(v=>v.id===b.dataset.realDetail);if(v){$('[data-real-details]').innerHTML=terms(v)+(c?`<p>Status: ${esc({used:'Terpakai',expired:'Kedaluwarsa',active:'Aktif',reserved:'Pembayaran aktif'}[c.status])} · Diklaim ${esc(new Date(c.claimedAt).toLocaleString('id-ID'))}</p>`:'')+(gift?`<p>Hadiah belum diklaim. Timer mulai setelah menekan Klaim.</p><button class="button button--primary" type="button" data-real-claim="${esc(gift.issuanceId)}" data-real-gift-expiry="${gift.expiresAt}">Klaim voucher</button>`:'<button class="v-outline-button" data-real-wallet type="button">Kembali ke voucher</button>');open('real-detail');}}
   if(b.dataset.realClaim){b.disabled=true;try{await ensureReady();const result=await api('claim',{id:b.dataset.realClaim});updateWallet(result);if(f)void quote();open('real-wallet');notify('Voucher berhasil diklaim. Masa aktif sudah berjalan.');}catch(e){open('real-wallet');notify(e.message);}finally{b.disabled=false;}}
   if(b.dataset.realUse){
    if(walletLoading)return;const id=b.dataset.realUse;walletBusy(true);
    try{
     if(selected.includes(id))selected=selected.filter(x=>x!==id);
     else{
      if(f){const check=availabilityFor(id);if(availabilityBusy||!check?.eligible){notify(check?.reason||'Syarat voucher sedang diperiksa. Coba lagi.');return;}}
      const chosen=[...selected,id].map(id=>wallet.claims.find(c=>c.issuanceId===id)?.voucher).filter(Boolean);
      if(chosen.filter(v=>!v.type.startsWith('shipping')).length>2||chosen.filter(v=>v.type.startsWith('shipping')).length>1){notify('Maksimal 2 voucher produk dan 1 ongkir.');return;}
      selected.push(id);
     }
     save();renderWallet();if(f)await quote();else notify('Voucher dipilih. Syarat diperiksa lagi di keranjang.');
    }finally{walletBusy(false);}
   }
   if(b.dataset.realReopen){const o=wallet.orders.find(o=>o.id===b.dataset.realReopen);if(o)whatsApp(o);}
   if(b.hasAttribute('data-real-gift')){b.disabled=true;try{await ensureReady();const result=await api('draw',{id:b.dataset.realGift});await refreshWallet();$('[data-real-details]').innerHTML=giftContent(campaigns.find(c=>c.id===b.dataset.realGift),result.offer,!!result.attempt.claimId);open('real-detail');}catch(e){open('real-wallet');notify(e.message);}finally{b.disabled=false;}}
  });
  initialize=()=>api('bootstrap').then(async result=>{offers=result.offers;campaigns=result.campaigns;const home=$('body.home-page main,body[data-page="home"] main');
   updateWallet(result);await quote();
   if(home)for(const campaign of result.campaigns){
    const marker='busipitDraw:'+campaign.id+':'+campaign.period;let done=false;try{done=localStorage.getItem(marker)==='1';}catch{}
    if(done)continue;
    try{const reward=await api('draw',{id:campaign.id});try{localStorage.setItem(marker,'1');}catch{}
     if(reward.offer&&!reward.repeated){await refreshWallet();$('[data-real-details]').innerHTML=giftContent(campaign,reward.offer);open('real-detail');}
    }catch{}
   }
   return result;});
  function historyError(error){const status=$('[data-history-status]');if(status){status.hidden=false;status.textContent=error.message;}}
  $('[data-history-retry]')?.addEventListener('click',async e=>{const button=e.currentTarget;button.disabled=true;try{await ensureReady();await refreshWallet();$('[data-history-status]').hidden=true;}catch(error){historyError(error);}finally{button.disabled=false;}});
  startReady().catch(historyError);setInterval(tick,1000);
  document.addEventListener('dimsum:cart-updated',quote);
  window.addEventListener('storage',e=>{if(e.key===selectionKey){selected=readSelection(e.newValue);save();refreshWallet().then(quote).catch(e=>notify(e.message));}});
 });
 function terms(v){return `<div class="v-voucher-terms"><h3>${esc(v.name)}</h3><strong>${esc(v.code)} · ${esc(benefit(v))}</strong><p>${esc(v.description)}</p><p>${esc(condition(v))}</p><p>Jumlah seluruh pesanan: minimal ${v.minPacks} pack${v.maxOrderPacks?', maksimal '+v.maxOrderPacks+' pack':''}, termasuk produk lain. ${v.maxOrderPacks?'Jika total pack melebihi batas ini, voucher tidak berlaku.':''} Potongan menanggung maksimal ${v.maxPacks} pack produk yang berlaku. Minimal belanja produk yang berlaku ${money(v.minSpend)}. ${v.maxDiscount?'Batas potongan '+money(v.maxDiscount)+'.':''}</p><p>Aktif ${v.durationMs/3600000} jam setelah klaim. Satu klaim dan satu pemakaian per penerbitan. Potongan voucher menggantikan reseller pada pack yang ditanggung jika lebih besar; tidak digandakan.</p></div>`;}
})();
