"use strict";
document.addEventListener('DOMContentLoaded',()=>{
 const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],request=window.BusipitVouchers.api;
 const connectionMarkup='<span class="v-server-status" data-admin-connection="checking" role="status" aria-live="polite"><span class="v-server-status__dot" aria-hidden="true"></span><span data-admin-connection-label>Menghubungkan…</span></span>';
 $('.v-login-form > p').insertAdjacentHTML('afterend',connectionMarkup);
 const topbarLink=$('.v-admin-topbar > a');
 const topbarActions=document.createElement('div');topbarActions.className='v-admin-topbar__actions';topbarLink.before(topbarActions);topbarActions.innerHTML=connectionMarkup;topbarActions.append(topbarLink);
 let connectionEpoch=0,requestSequence=0,completedSequence=0;
 function connection(state){
  if(navigator.onLine===false)state='offline';
  const labels={checking:'Menghubungkan…',connected:'Terhubung',slow:'Koneksi lambat',offline:'Tidak ada internet',disconnected:'Server tidak tersedia',expired:'Sesi berakhir'};
  const descriptions={checking:'Memeriksa koneksi server voucher.',connected:'Server voucher merespons normal. Status diperbarui saat panel digunakan.',slow:'Server merespons lambat. Tunggu hasil permintaan sebelum mencoba lagi.',offline:'Browser sedang offline. Sambungkan kembali internet.',disconnected:'Permintaan ke server gagal. Status diperiksa lagi saat koneksi kembali atau panel digunakan.',expired:'Masuk kembali sebagai admin untuk mengelola voucher.'};
  $$('[data-admin-connection]').forEach(el=>{el.dataset.adminConnection=state;el.title=descriptions[state];el.querySelector('[data-admin-connection-label]').textContent=labels[state];});
 }
 async function api(action,data={}){
  const sequence=++requestSequence,epoch=connectionEpoch,start=performance.now();
  const current=()=>epoch===connectionEpoch&&sequence>=completedSequence;
  const slowTimer=setTimeout(()=>{if(current()&&sequence===requestSequence)connection('slow');},4000);
  try{
   const result=await request(action,data);
   if(current()){completedSequence=sequence;connection(performance.now()-start>=4000?'slow':'connected');}
   return result;
  }catch(error){
   if(current()&&error.name!=='AbortError'){
    completedSequence=sequence;
    const failed=!error.code||['NETWORK','SERVER','SETUP'].includes(error.code);
    connection(failed?'disconnected':error.code==='AUTH'?'expired':performance.now()-start>=4000?'slow':'connected');
   }
   throw error;
  }finally{clearTimeout(slowTimer);}
 }
 window.addEventListener('offline',()=>{connectionEpoch++;connection('offline');});
 window.addEventListener('online',()=>{connectionEpoch++;connection('checking');api('session').catch(()=>{});});
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v),icon=n=>window.dimsumIcon(n);
 const products=window.DIMSUM_DATA.products,form=$('[data-voucher-design-form]');
 let state={issuances:[],claims:[],orders:[],drafts:[],campaigns:[],audit:[]},editing=null,generationKey=null,simulationSequence=0;
 function field(id,label,input,help=''){return `<div class="form-field"><label for="${id}">${label}</label>${input}${help?`<small>${help}</small>`:''}</div>`;}
 function numberField(id,label,value,min=0,max=10000000,required=true){return field(id,label,`<input id="${id}" name="${id}" type="number" inputmode="numeric" value="${value}" min="${min}" max="${max}" step="1" ${required?'required':''}>`);}
 form.innerHTML = `<h2 class="v-field-heading"><span class="v-step">1</span>Identitas & manfaat</h2>` +
      field("voucher-name", "Nama voucher", '<input id="voucher-name" name="voucher-name" value="Ayam favorit, lebih hemat" maxlength="100" required>') +
      field("voucher-type", "Jenis manfaat", '<select id="voucher-type" name="voucher-type"><option value="pack">Potongan rupiah / pack</option><option value="subtotal">Potongan rupiah dari belanja</option><option value="percent">Diskon persentase</option><option value="shipping">Gratis ongkir</option><option value="shipping-cap">Subsidi ongkir</option></select>') +
      `<div class="v-field-pair" data-amount-fields>${numberField("voucher-amount", "Potongan (Rp)", 4000, 1)}${numberField("voucher-max-discount", "Batas potongan (Rp)", "", 1, 10000000, false)}</div>` +
      field("voucher-description", "Penjelasan singkat", '<textarea id="voucher-description" name="voucher-description" maxlength="300" placeholder="Contoh: Nikmati potongan untuk Siomay Ayam.">Nikmati potongan untuk Siomay Ayam.</textarea>') +
      `<h2 class="v-field-heading"><span class="v-step">2</span>Produk & syarat belanja</h2>` +
      field("voucher-scope", "Produk yang berlaku", '<select id="voucher-scope" name="voucher-scope"><option value="selected">Pilih produk tertentu</option><option value="siomay">Semua seri Siomay</option><option value="all">Semua produk</option></select>') +
      `<fieldset class="form-field" data-product-options><legend class="form-legend">Pilih produk</legend><div class="v-product-options">${products.filter((product) => product.available !== false).map((product) => `<label><input type="checkbox" name="product" value="${esc(product.id)}" ${product.id === "rasa-ayam" ? "checked" : ""}><span>${esc(product.name)}</span></label>`).join("")}</div></fieldset>` +
      `<div class="v-field-pair">${numberField("voucher-min-pack", "Min. pack pesanan", 1, 1, 1000)}${numberField("voucher-max-order", "Maks. pack pesanan", "", 1, 1000, false)}</div>` +
      `<div class="v-field-pair">${numberField("voucher-max-pack", "Pack yang didiskon", 2, 1, 1000)}${numberField("voucher-min-order", "Min. belanja (Rp)", "", 0, 10000000, false)}</div>` +
      `<div class="v-hint">${icon("tag")}<p>Batas pack yang didiskon dihitung bersama untuk semua produk dalam voucher ini, per pesanan. Setiap produk memakai satu voucher terbaik; potongan reseller tidak digandakan.</p></div>` +
      `<div data-shipping-fields hidden>${field("voucher-region", "Wilayah pengiriman", '<input id="voucher-region" name="voucher-region" placeholder="Contoh: Surabaya, Lamongan" maxlength="200">', "Pisahkan wilayah dengan koma. Berlaku untuk delivery.")}</div>` +
      `<h2 class="v-field-heading"><span class="v-step">3</span>Kode, kuota & masa aktif</h2>` +
      field("voucher-code-mode", "Cara membuat kode", '<select id="voucher-code-mode" name="voucher-code-mode"><option value="auto">Kode acak berbeda untuk setiap kode</option><option value="manual">Tulis satu kode sendiri</option></select>') +
      `<div data-manual-code hidden>${field("voucher-code", "Kode voucher", '<input id="voucher-code" name="voucher-code" placeholder="Contoh: AYAMHEMAT" maxlength="30" pattern="[A-Za-z0-9_-]+" autocomplete="off">')}</div>` +
      `<div class="v-field-pair">${numberField("voucher-code-count", "Jumlah kode", 1, 1, 100)}${numberField("voucher-quota", "Kuota browser / kode", 5, 1, 1000)}</div>` +
      `<div class="v-field-pair">${numberField("voucher-duration", "Durasi setelah klaim", 2, 1, 365)}${field("voucher-duration-unit", "Satuan waktu", '<select id="voucher-duration-unit" name="voucher-duration-unit"><option>jam</option><option>hari</option></select>')}</div>` +
      field("voucher-deadline", "Terakhir menerima klaim", '<input id="voucher-deadline" name="voucher-deadline" type="datetime-local"  required>') +
      `<div class="v-hint">${icon("clock")}<p>Klaim mengurangi kuota dan memulai masa aktif. Jatah tidak kembali bila voucher kedaluwarsa tanpa dipakai. Klaim sekali per browser untuk setiap penerbitan kode.</p></div>` +
      `<button class="button button--primary button--full" type="submit" data-add-draft>${icon("plus")}Tambahkan ke rancangan</button><button class="v-text-button" type="button" data-reset-draft hidden>Batalkan edit</button>`;
 form.querySelector('[data-add-draft]').insertAdjacentHTML('beforebegin',field('voucher-start','Mulai menerima klaim','<input id="voucher-start" type="datetime-local">')+field('voucher-reseller','Ketentuan reseller','<select id="voucher-reseller"><option value="best">Ganti reseller jika voucher lebih besar</option><option value="exclude">Khusus pesanan di bawah 5 pack</option></select>')+field('voucher-public','Tampilkan di beranda','<select id="voucher-public"><option value="false">Tidak, bagikan kode saja</option><option value="true">Ya, untuk voucher ongkir</option></select>')+field('voucher-enabled','Distribusi awal','<select id="voucher-enabled"><option value="true">Terima klaim</option><option value="false">Hentikan klaim</option></select>'));
 const fieldHelp={
  'voucher-public':'Beranda menampilkan voucher ongkir untuk klaim langsung. Untuk hadiah khusus penerima yang dipilih acak, buat voucher lengkap di menu Hadiah acak.',
  'voucher-min-pack':'Minimal jumlah pack dari seluruh isi keranjang. Contoh: isi 5 berarti total pesanan harus minimal 5 pack, boleh campur produk.',
  'voucher-max-order':'Syarat batas total pack pesanan, termasuk produk lain. Contoh: isi 1 berarti voucher tidak berlaku jika keranjang berisi 2 pack atau lebih. Kosongkan jika tidak ada batas.',
  'voucher-max-pack':'Jumlah pack yang mendapat potongan, bukan batas isi keranjang. Contoh: isi 1 dan pelanggan membeli 3 pack Ayam, hanya 1 pack yang didiskon jika syarat pesanan terpenuhi. Batas ini dibagi ke seluruh produk yang berlaku.',
  'voucher-min-order':'Minimal subtotal harga normal untuk produk yang berlaku saja. Produk di luar cakupan voucher tidak dihitung. Kosongkan jika tidak ada syarat nominal.',
  'voucher-max-discount':'Batas total rupiah potongan voucher dalam satu pesanan, bukan per pack. Kosongkan untuk mengikuti nominal atau persentase voucher.',
  'voucher-quota':'Jumlah browser berbeda yang boleh klaim setiap kode. Klaim langsung mengurangi kuota, termasuk jika voucher akhirnya kedaluwarsa tanpa dipakai. Pada hadiah acak, jatah dialokasikan ke penerima dulu; angka sudah klaim bertambah saat pelanggan menekan Klaim.',
  'voucher-duration':'Masa aktif mulai ketika pelanggan klaim. Batas menerima klaim mengatur kapan kode bisa diambil; durasi ini mengatur kapan voucher milik pelanggan berakhir.'
 };
 for(const [id,description] of Object.entries(fieldHelp)){
  const input=$('#'+id),label=form.querySelector(`label[for="${id}"]`),row=document.createElement('div');row.className='v-field-label';label.before(row);row.append(label);
  row.insertAdjacentHTML('beforeend',`<span class="v-field-help"><button type="button" class="v-help-button" data-field-help="${id}-help" aria-label="Penjelasan ${esc(label.textContent)}" aria-expanded="false" aria-controls="${id}-help"><span aria-hidden="true">?</span></button><span class="v-help-popup" id="${id}-help" role="note" hidden>${esc(description)}</span></span>`);input.setAttribute('aria-describedby',id+'-help');
 }
 let activeHelp;
 function closeHelp(){if(!activeHelp)return;$('#'+activeHelp.dataset.fieldHelp).hidden=true;activeHelp.setAttribute('aria-expanded','false');activeHelp=null;}
 function positionHelp(){if(!activeHelp)return;const popup=$('#'+activeHelp.dataset.fieldHelp),r=activeHelp.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight){closeHelp();return;}popup.style.width=Math.min(320,innerWidth-32)+'px';popup.style.left=Math.max(16,Math.min(r.right-320,innerWidth-popup.offsetWidth-16))+'px';popup.style.top=Math.max(16,Math.min(r.bottom+6,innerHeight-popup.offsetHeight-16))+'px';}
 document.addEventListener('click',e=>{const button=e.target.closest('[data-field-help]');if(button){const same=activeHelp===button;closeHelp();if(!same){activeHelp=button;$('#'+button.dataset.fieldHelp).hidden=false;button.setAttribute('aria-expanded','true');positionHelp();}}else if(!e.target.closest('.v-help-popup'))closeHelp();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeHelp){const button=activeHelp;closeHelp();button.focus();}});
 window.addEventListener('resize',positionHelp);window.addEventListener('scroll',positionHelp,true);
 const dateValue=t=>{const d=new Date(t);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 $('#voucher-deadline').value=dateValue(Date.now()+7*86400000);
 function toast(msg){const el=$('.v-toast');el.textContent=msg;el.hidden=false;setTimeout(()=>el.hidden=true,5000);}
 function panel(name){$$('[data-admin-panel]').forEach(el=>el.hidden=el.dataset.adminPanel!==name);$$('[data-admin-nav]').forEach(el=>{if(el.dataset.adminNav===name)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});}
 function config(source=form){const q=id=>source.querySelector('[data-voucher-field="'+id+'"]'),n=id=>Number(q(id).value)||null;return {id:source===form?editing||undefined:undefined,name:q('voucher-name').value,description:q('voucher-description').value,type:q('voucher-type').value,scope:q('voucher-scope').value,products:[...source.querySelectorAll('[name="product"]:checked')].map(el=>el.value),amount:n('voucher-amount')||0,maxDiscount:n('voucher-max-discount'),minPacks:n('voucher-min-pack'),maxOrderPacks:n('voucher-max-order'),maxPacks:n('voucher-max-pack')||1,minSpend:n('voucher-min-order')||0,regions:q('voucher-region').value.split(',').map(r=>r.trim()).filter(Boolean),codeMode:q('voucher-code-mode').value,code:q('voucher-code').value,codeCount:n('voucher-code-count'),quota:n('voucher-quota'),durationMs:n('voucher-duration')*(q('voucher-duration-unit').value==='hari'?86400000:3600000),start:q('voucher-start').value?new Date(q('voucher-start').value).getTime():Date.now(),end:new Date(q('voucher-deadline').value).getTime(),reseller:q('voucher-reseller').value,public:q('voucher-public').value==='true',enabled:q('voucher-enabled').value==='true'};}
 function fields(source=form){const $=selector=>source.querySelector(selector.replace(/#(voucher-[a-z-]+)/g,'[data-voucher-field="$1"]')); const type=$('#voucher-type').value,ship=type.startsWith('shipping'),manual=$('#voucher-code-mode').value==='manual';$('[data-amount-fields]').hidden=false;$('#voucher-amount').closest('.form-field').hidden=type==='shipping';$('#voucher-amount').disabled=type==='shipping';$('#voucher-max-discount').disabled=false;$('[data-shipping-fields]').hidden=!ship;$('#voucher-region').disabled=!ship;$('#voucher-region').required=ship;$('[data-product-options]').hidden=ship||$('#voucher-scope').value!=='selected';$('[data-manual-code]').hidden=!manual;$('#voucher-code').disabled=!manual;$('#voucher-code').required=manual;if(manual)$('#voucher-code-count').value='1';$('#voucher-code-count').readOnly=manual;$('#voucher-amount').max=type==='percent'?'100':'10000000';source.querySelector('label[for="'+$('#voucher-amount').id+'"]').textContent=type==='percent'?'Potongan (%)':'Potongan (Rp)';if(type==='percent'&&Number($('#voucher-amount').value)>100)$('#voucher-amount').value=20;}
 // One set of field rules for the normal voucher and random voucher forms.
 form.querySelectorAll('[id^="voucher-"]').forEach(el=>{if(el.matches('input,select,textarea'))el.dataset.voucherField=el.id;});
 const randomForm=$('[data-random-design-form]'),randomFields=document.createElement('div');
 randomFields.className='v-form-grid v-random-fields';randomFields.dataset.randomVoucherFields='';
 randomForm.querySelector('#campaign-voucher').closest('.form-field').before(randomFields);
 randomFields.innerHTML=form.innerHTML;
 randomFields.querySelectorAll('[data-add-draft],[data-reset-draft]').forEach(el=>el.remove());
 for(const el of randomFields.querySelectorAll('*'))for(const attr of ['id','for','name','aria-describedby','aria-controls','data-field-help']){
  const value=el.getAttribute(attr);if(value?.startsWith('voucher-'))el.setAttribute(attr,'random-'+value);
 }
 for(const name of ['public','enabled'])randomFields.querySelector('[data-voucher-field="voucher-'+name+'"]').closest('.form-field').hidden=true;
 randomFields.querySelector('[data-voucher-field="voucher-name"]').value='Kejutan Siomay minggu ini';
 randomFields.querySelector('[data-voucher-field="voucher-deadline"]').value=$('#voucher-deadline').value;
 randomFields.querySelector('[data-voucher-field="voucher-code-count"]').max='30';
 randomFields.querySelector('[data-voucher-field="voucher-code-count"]').insertAdjacentHTML('afterend','<small>Maksimal 30 kode dalam satu kampanye.</small>');
 randomForm.insertAdjacentHTML('afterbegin',field('campaign-source','Voucher hadiah','<select id="campaign-source"><option value="new">Buat voucher acak baru</option><option value="existing">Gunakan voucher yang sudah dibuat</option></select>'));
 const originalGiftField=$('#campaign-voucher').closest('.form-field');originalGiftField.querySelector('label').textContent='Pilih voucher yang sudah dibuat';
 let randomTimer,randomSequence=0,randomSubmission=null;
 function campaignConfig(){return {name:$('#campaign-name').value,description:$('#campaign-description').value,pool:[$('#campaign-voucher').value],quota:Number($('#campaign-quota').value),minOrders:Number($('#campaign-min-orders').value),periodMs:Number($('#campaign-period').value)*86400000,probability:Number($('#campaign-probability').value)*10000,start:new Date($('#campaign-start').value+'T00:00').getTime(),end:new Date($('#campaign-end').value+'T23:59:59').getTime()};}
 function randomMode(){
  const fresh=$('#campaign-source').value==='new';randomFields.hidden=!fresh;originalGiftField.hidden=fresh;
  randomFields.querySelectorAll('input,select,textarea').forEach(el=>el.disabled=!fresh);
  $('#campaign-voucher').disabled=fresh;$('#campaign-voucher').required=!fresh;
  if(fresh)fields(randomFields);
  const button=randomForm.querySelector('[type="submit"]'),label=fresh?'Generate & aktifkan hadiah acak':'Simpan kampanye';
  if(button.textContent!==label)button.textContent=label;
 }
 function randomPreview(){
  const fresh=$('#campaign-source').value==='new';
  const v=fresh?config(randomFields):state.issuances.find(v=>v.id===$('#campaign-voucher').value);
  const c=campaignConfig(),preview=$('[data-random-preview]');
  const scope=v?(v.type.startsWith('shipping')?'Delivery ke '+v.regions.join(', '):v.scope==='selected'?products.filter(p=>v.products.includes(p.id)).map(p=>p.name).join(', '):v.scope==='siomay'?'Semua seri Siomay':'Semua produk'):'';
  preview.innerHTML=`<span class="v-pill v-pill--green">Preview hadiah pelanggan</span><h2>${esc(c.name||'Isi judul kejutanmu')}</h2>${c.description?`<p>${esc(c.description)}</p>`:''}${v?`<div class="v-random-benefit"><strong>${esc(benefit(v))}</strong><p>${esc(scope)}</p><small>Pesanan ${v.minPacks}–${v.maxOrderPacks||'tanpa batas'} pack · ${v.maxPacks} pack mendapat potongan</small>${v.minSpend?`<p>Min. belanja ${money(v.minSpend)}</p>`:''}${v.maxDiscount?`<p>Maks. potongan ${money(v.maxDiscount)}</p>`:''}<p>${v.durationMs/3600000} jam setelah Klaim</p>${Number.isFinite(v.end)?`<small>Batas klaim: ${esc(dateLabel(v.end))}</small>`:''}<p>${v.codeCount} kode × ${v.quota} penerima/kode</p><code>${esc(v.codeMode==='manual'?v.code||'Isi kode voucher':'Kode dibuat saat Generate')}</code></div>`:'<p>Belum ada voucher yang bisa dipilih. Pilih Buat voucher acak baru untuk membuatnya di sini.</p>'}<p>${c.quota} hadiah/periode · Peluang ${c.probability/10000}%<br>Satu kesempatan setiap ${c.periodMs/86400000} hari${c.minOrders?' · Min. '+c.minOrders+' pesanan sebelumnya':''}</p><p class="v-fineprint">Hanya penerima terpilih yang melihat penawaran voucher. Belum aktif sebelum Klaim; timer mulai setelah Klaim.</p>`;
 }
 async function randomSimulation(){
  const sequence=++randomSequence,box=$('[data-random-simulation]');
  const fresh=$('#campaign-source').value==='new',v=fresh?config(randomFields):state.issuances.find(v=>v.id===$('#campaign-voucher').value);
  if(!v){box.textContent='';return;}
  try{const {preview}=await api('preview',{voucher:v});if(sequence!==randomSequence)return;
   box.innerHTML=`<h3>Contoh potongan</h3>${preview.pricing?`<p>Harga normal ${money(preview.pricing.subtotal)}</p><strong class="v-random-total">${money(preview.pricing.total)}</strong><p>Voucher mengurangi ${money(preview.pricing.voucherDiscount)}${preview.pricing.rejected.length?'<br>'+preview.pricing.rejected.map(r=>esc(r.reason)).join(' '):''}</p>`:`<p>${esc(preview.explanation)}</p>`}<p class="v-fineprint">Batas atas biaya semua kode: <strong>${preview.exposure===null?'Mengikuti ongkir, tanpa batas nominal':money(preview.exposure||0)}</strong></p>`;
  }catch(error){if(sequence===randomSequence)box.textContent=error.message;}
 }
 function randomChanged(){randomSubmission=null;randomSequence++;randomMode();randomPreview();$('[data-random-simulation]').textContent='';clearTimeout(randomTimer);randomTimer=setTimeout(randomSimulation,500);}
 randomForm.addEventListener('input',randomChanged);randomForm.addEventListener('change',randomChanged);
 randomForm.addEventListener('submit',async e=>{
  e.preventDefault();if(!randomForm.reportValidity())return;const button=e.submitter;
  if(button.disabled)return;button.disabled=true;clearTimeout(randomTimer);
  // Freeze the payload/key across network retries, including the default start time.
  randomSubmission||={action:$('#campaign-source').value==='new'?'generateCampaign':'campaign',data:{campaign:campaignConfig(),...($('#campaign-source').value==='new'?{voucher:config(randomFields),key:window.BusipitVouchers.requestKey()}: {})}};
  try{const result=await api(randomSubmission.action,randomSubmission.data);
   await reload();toast(result.issuances?`${result.issuances.length} kode dan kampanye hadiah berhasil diterbitkan.`:'Kampanye hadiah tersimpan.');
   $('[data-saved-campaigns]').scrollIntoView({block:'nearest',behavior:'smooth'});
  }catch(error){toast(error.message);}finally{button.disabled=false;}
 });
 let timer;
 async function simulate(){const sequence=++simulationSequence;try{const {preview}=await api('preview',{voucher:config()});if(sequence!==simulationSequence)return;$('[data-admin-simulation]').innerHTML=`<span class="v-pill v-pill--yellow">Simulasi dari server</span><h2>Periksa sebelum generate</h2>${preview.pricing?`<p>Subtotal harga normal ${money(preview.pricing.subtotal)}</p><div class="v-simulation-price">${money(preview.pricing.total)}</div><p>Potongan voucher ${money(preview.pricing.voucherDiscount)} · reseller ${money(preview.pricing.resellerDiscount)}</p><p>${preview.pricing.applied.map(v=>`${esc(v.code||'Voucher')} · ${v.packs} pack`).join('<br>')}</p><p>${preview.pricing.rejected.map(r=>esc(r.reason)).join(' ')}</p>`:'<p>'+esc(preview.explanation)+'</p>'}<p><strong>Batas atas biaya promo: ${preview.exposure===null?'Tidak dapat ditentukan (ongkir tanpa batas)':money(preview.exposure||0)}</strong></p><p class="v-fineprint">Perkiraan biaya adalah batas atas, bukan jaminan biaya aktual. Pack diskon dihitung bersama untuk semua produk dalam voucher ini, per pesanan. Syarat min/maks. pack pesanan menghitung seluruh isi keranjang.</p>${preview.eligible?`<details><summary>Produk & harga yang berlaku</summary>${preview.eligible.map(p=>`<p>${esc(p.name)} · ${money(p.price)} / pack</p>`).join('')}</details>`:''}`;}catch(e){if(sequence===simulationSequence)$('[data-admin-simulation]').textContent=e.message;}}
 async function reload(){state=await api('admin');render();}
 const benefit=v=>({pack:money(v.amount)+' / pack',subtotal:money(v.amount)+' belanja',percent:v.amount+'%',shipping:'Gratis ongkir','shipping-cap':'Subsidi '+money(v.amount)})[v.type];
 const now=()=>window.BusipitVouchers.now();
 const status=v=>v.archivedAt?'archived':!v.enabled?'paused':v.end<=now()?'expired':v.start>now()?'scheduled':v.claimed>=v.quota?'quota-full':'active';
 const ongoing=v=>['active','scheduled','quota-full'].includes(status(v));
 const inHistory=v=>!ongoing(v)&&v.closedAt+(state.historyRetentionMs||14*86400000)>now();
 const statusLabel=v=>({active:'Klaim dibuka',paused:'Klaim dihentikan',archived:'Diarsipkan',expired:'Masa klaim berakhir',scheduled:'Terjadwal','quota-full':'Kuota habis'})[status(v)];
 const dateLabel=t=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(t)+' WIB';
 function voucherCard(v){return `<article class="v-admin-voucher"><span class="v-pill">${statusLabel(v)}</span><h2>${esc(v.name)}</h2><code>${esc(v.code)}</code><p>${esc(benefit(v))}<br>${v.durationMs/3600000} jam setelah klaim</p><p class="v-fineprint">Klaim sampai <time datetime="${new Date(v.end).toISOString()}">${esc(dateLabel(v.end))}</time></p><div class="v-quota"><span>${v.claimed} / ${v.quota} sudah klaim</span><strong>${Math.max(0,v.quota-v.claimed-(v.waitingClaims||0))} tersisa</strong></div><div class="v-quota-bar"><span style="width:${100*v.claimed/v.quota}%"></span></div><div class="v-quota"><span>${state.claims.filter(c=>c.issuanceId===v.id&&c.usedAt).length} terpakai</span></div>${v.waitingClaims?`<p class="v-fineprint">${v.waitingClaims} hadiah menunggu klaim; timer belum berjalan.</p>`:''}${status(v)==='quota-full'?'<p class="v-fineprint">Semua jatah sudah diklaim. Voucher tetap tercatat sampai batas klaim berakhir.</p>':''}<div class="v-admin-voucher__foot"><button class="v-text-button" data-real-admin-detail="${esc(v.id)}" type="button">Detail</button>${!v.archivedAt?`${v.end>now()?`<button class="v-text-button" data-real-admin-stop="${esc(v.id)}" type="button">${v.enabled?'Hentikan klaim':'Buka klaim'}</button>`:''}<button class="v-text-button" data-real-admin-archive="${esc(v.id)}" type="button">Arsipkan</button>`:''}</div></article>`;}
 let lifecycleTimer;
 function scheduleLifecycle(){
  clearTimeout(lifecycleTimer);const retention=state.historyRetentionMs||14*86400000;
  const upcoming=state.issuances.flatMap(v=>[v.start,v.end,v.closedAt+retention]).concat(state.audit.map(a=>a.at+retention)).filter(t=>t>now());
  if(upcoming.length)lifecycleTimer=setTimeout(render,Math.min(2147483647,Math.max(1,Math.min(...upcoming)-now()+1)));
 }
 function render(){
  const query=$('[data-voucher-search]').value.toLowerCase(),filter=$('[data-voucher-filter]').value;
  const list=state.issuances.filter(v=>(filter==='active'?ongoing(v):filter==='all'?(ongoing(v)||inHistory(v))&&status(v)!=='archived':status(v)===filter&&(ongoing(v)||inHistory(v)))&&(v.code+' '+v.name).toLowerCase().includes(query));
  $('[data-admin-voucher-list]').innerHTML=list.map(voucherCard).join('')||'<div class="v-card">Belum ada voucher yang cocok.</div>';
  $('[data-admin-closed-vouchers]').innerHTML=state.issuances.filter(inHistory).sort((a,b)=>b.closedAt-a.closedAt).map(voucherCard).join('')||'<div class="v-card">Belum ada voucher selesai dalam 14 hari terakhir.</div>';
  $('[data-admin-featured]').innerHTML=state.issuances.filter(ongoing).slice(-3).map(v=>`<div class="v-admin-mini"><span class="v-icon-box">${icon('ticket')}</span><div><strong>${esc(v.code)}</strong><small>${esc(benefit(v))} · ${v.claimed}/${v.quota} klaim · ${statusLabel(v)}</small></div></div>`).join('')||'<p>Belum ada promo berjalan.</p>';
  $$('[data-draft-count]').forEach(el=>el.textContent=state.drafts.length);$('[data-generate-demo]').disabled=!state.drafts.length;
  $('[data-draft-list]').innerHTML=state.drafts.map(d=>`<article class="v-draft"><strong>${esc(d.name)}</strong><p>${esc(benefit(d))} · ${d.codeCount} kode × ${d.quota} browser<br>Pesanan ${d.minPacks}–${d.maxOrderPacks||'tanpa batas'} pack; ${d.maxPacks} pack diskon<br>${d.durationMs/3600000} jam setelah klaim</p><div class="v-draft-actions"><button class="v-text-button" type="button" data-real-edit="${esc(d.id)}">Edit</button><button class="v-text-button" type="button" data-real-draft-preview="${esc(d.id)}">Detail</button><button class="v-text-button" type="button" data-real-delete="${esc(d.id)}">Hapus</button></div></article>`).join('')||'<p>Rancangan masih kosong.</p>';
  const used=state.claims.filter(c=>c.usedAt);const stats={available:state.issuances.filter(v=>status(v)==='active').length,claimed:state.claims.length,used:used.length,discount:money(state.orders.filter(o=>o.status==='confirmed').reduce((n,o)=>n+o.pricing.voucherDiscount,0))};$$('[data-real-stat]').forEach(el=>el.textContent=stats[el.dataset.realStat]);
  $('[data-admin-history]').innerHTML=state.audit.filter(a=>a.at+(state.historyRetentionMs||14*86400000)>now()).slice().reverse().map(a=>`<article class="v-history-item"><span class="v-icon-box">${icon('clock')}</span><div><strong>${esc(a.action)}</strong><p>${esc(a.code||state.issuances.find(v=>v.id===a.issuanceId)?.code||'')} ${esc(a.orderId||'')}</p><small>${esc(new Date(a.at).toLocaleString('id-ID'))}</small></div></article>`).join('')||'<p>Belum ada aktivitas.</p>';
  const selected=$('#campaign-voucher').value;
  $('#campaign-voucher').innerHTML=state.issuances.filter(v=>status(v)==='active').map(v=>`<option value="${esc(v.id)}">${esc(v.code)} · ${esc(benefit(v))}</option>`).join('');
  if(state.issuances.some(v=>v.id===selected&&status(v)==='active'))$('#campaign-voucher').value=selected;
  $('[data-saved-campaigns]').innerHTML=state.campaigns.length?state.campaigns.slice().reverse().map(c=>`<article class="v-draft"><strong>${esc(c.name)}</strong><p>${esc(c.description)}<br>${c.quota} hadiah/periode · ${c.periodMs/86400000} hari</p><p>Kode: ${c.pool.map(id=>esc(state.issuances.find(v=>v.id===id)?.code||'')).join(', ')}</p></article>`).join(''):'<p class="v-fineprint">Belum ada kampanye yang diterbitkan.</p>';
  randomPreview();scheduleLifecycle();
 }
 function detail(html){$('[data-admin-details]').innerHTML=html;$('#admin-detail').showModal();}
 function reset(){editing=null;generationKey=null;$('[data-add-draft]').textContent='Tambahkan ke rancangan';$('[data-reset-draft]').hidden=true;}
 function edit(d){editing=d.id;const map={'voucher-name':d.name,'voucher-description':d.description,'voucher-type':d.type,'voucher-scope':d.scope,'voucher-amount':d.amount,'voucher-max-discount':d.maxDiscount||'','voucher-min-pack':d.minPacks,'voucher-max-order':d.maxOrderPacks||'','voucher-max-pack':d.maxPacks,'voucher-min-order':d.minSpend,'voucher-region':d.regions.join(', '),'voucher-code-mode':d.codeMode,'voucher-code':d.code,'voucher-code-count':d.codeCount,'voucher-quota':d.quota,'voucher-duration':d.durationMs/3600000,'voucher-duration-unit':'jam','voucher-start':dateValue(d.start),'voucher-deadline':dateValue(d.end),'voucher-reseller':d.reseller,'voucher-public':String(d.public),'voucher-enabled':String(d.enabled)};for(const [id,value]of Object.entries(map))$('#'+id).value=value;[...form.querySelectorAll('[name="product"]')].forEach(el=>el.checked=d.products.includes(el.value));fields();simulate();$('[data-add-draft]').textContent='Simpan perubahan rancangan';$('[data-reset-draft]').hidden=false;panel('create');}
 form.addEventListener('change',()=>{fields();clearTimeout(timer);timer=setTimeout(simulate,350);});form.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(simulate,350);});
 form.addEventListener('submit',async e=>{e.preventDefault();if(!form.reportValidity())return;e.submitter.disabled=true;try{await api('draft',{voucher:config()});reset();await reload();toast('Rancangan tersimpan. Belum bisa diklaim sampai Generate.');}catch(e){toast(e.message);}finally{$('[data-add-draft]').disabled=false;}});
 $('[data-login-design]').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const result=await api('login',{email:$('#admin-email').value,password:$('#admin-password').value});$('#admin-password').value='';if(result.admin){state=result.admin;render();}else await reload();$('[data-admin-login]').hidden=true;$('[data-admin-shell]').hidden=false;panel('overview');simulate();}catch(e){toast(e.message);}finally{b.disabled=false;}});
 $('#campaign-start').value=dateValue(Date.now()).slice(0,10);$('#campaign-end').value=dateValue(Date.now()+7*86400000).slice(0,10);
 $('#campaign-name').closest('.form-field').insertAdjacentHTML('afterend',field('campaign-description','Caption untuk pelanggan','<textarea id="campaign-description" maxlength="300" rows="3" placeholder="Contoh: Kejutan khusus pesanan di bawah 5 pack. Hemat Rp3.000 per pack untuk maksimal 2 pack Siomay."></textarea>','Judul memakai nama kampanye. Caption tampil di beranda dan popup hadiah.'));

 $('#campaign-quota').closest('.v-field-pair').insertAdjacentHTML('beforebegin','<h2 class="v-field-heading"><span class="v-step">4</span>Pembagian acak</h2>');
 $('#campaign-quota').closest('.v-field-pair').insertAdjacentHTML('afterend',field('campaign-min-orders','Minimal pesanan sebelumnya','<input type="number" id="campaign-min-orders" min="0" max="1000" value="0" required>'));
 $('#campaign-period').innerHTML='<option value="7">Setiap 7 hari</option><option value="3">Setiap 3 hari</option><option value="14">Setiap 14 hari</option>';
 $('#campaign-quota').closest('.v-field-pair').insertAdjacentHTML('afterend',field('campaign-probability','Peluang hadiah (%)','<input type="number" id="campaign-probability" min="0" max="100" step="1" value="25" required>'));
 randomMode();randomPreview();
 $('[data-voucher-search]').addEventListener('input',render);$('[data-voucher-filter]').addEventListener('change',render);
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
  try{
   if(b.dataset.adminNav)panel(b.dataset.adminNav);
   if(b.hasAttribute('data-admin-close'))$('#admin-detail').close();
   if(b.hasAttribute('data-leave-admin')){await api('logout');$('[data-admin-shell]').hidden=true;$('[data-admin-login]').hidden=false;}
   if(b.hasAttribute('data-reset-draft'))reset();
   if(b.dataset.realEdit)edit(state.drafts.find(d=>d.id===b.dataset.realEdit));
   if(b.dataset.realDelete){await api('deleteDraft',{id:b.dataset.realDelete});reset();await reload();}
   if(b.dataset.realDraftPreview){const d=state.drafts.find(d=>d.id===b.dataset.realDraftPreview);detail(`<h3>${esc(d.name)}</h3><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px">${esc(JSON.stringify(d,null,2))}</pre>`);}
   if(b.hasAttribute('data-generate-demo')){b.disabled=true;try{generationKey||=window.BusipitVouchers.requestKey();const result=await api('generate',{ids:state.drafts.map(d=>d.id),key:generationKey});reset();await reload();panel('vouchers');toast(`${result.issuances.length} kode berhasil diterbitkan.`);}finally{b.disabled=!state.drafts.length;}}
   if(b.dataset.realAdminStop){const v=state.issuances.find(v=>v.id===b.dataset.realAdminStop);if(confirm(v.enabled?'Hentikan klaim baru? Voucher yang sudah diklaim tetap berlaku.':'Buka kembali klaim voucher ini?')){await api('update',{id:v.id,changes:{enabled:!v.enabled}});await reload();}}
   if(b.dataset.realAdminArchive){if(confirm('Arsipkan voucher ini? Klaim baru dihentikan dan kode bisa diterbitkan ulang. Voucher yang sudah diklaim tetap berlaku sampai kedaluwarsa.')){await api('archive',{id:b.dataset.realAdminArchive});await reload();toast('Voucher diarsipkan. Kode siap untuk penerbitan baru.');}}
   if(b.dataset.realAdminDetail){const v=state.issuances.find(v=>v.id===b.dataset.realAdminDetail),claims=state.claims.filter(c=>c.issuanceId===v.id);detail(`<h3>${esc(v.name)}</h3><code>${esc(v.code)}</code><p>Penerbitan ${esc(v.id)}</p><p>${esc(benefit(v))} · ${v.maxPacks} pack diskon per pesanan</p><p>${esc(v.description)}</p><label for="admin-quota">Kuota klaim</label><input id="admin-quota" type="number" min="${v.claimed}" max="10000" value="${v.quota}">${!v.archivedAt?`<button class="v-outline-button" type="button" data-real-quota="${esc(v.id)}">Simpan kuota</button>`:''}${claims.map(c=>`<p>${c.usedAt?'Terpakai':c.expiresAt<Date.now()?'Kedaluwarsa':'Aktif'} · ${esc(new Date(c.claimedAt).toLocaleString('id-ID'))}${c.orderId?' · Pesanan '+esc(c.orderId):''}</p>`).join('')}`);}
   if(b.dataset.realQuota){await api('update',{id:b.dataset.realQuota,changes:{quota:Number($('#admin-quota').value)}});await reload();toast('Kuota diperbarui.');}
   const report=()=>state.issuances.map(v=>`${v.code} | ${benefit(v)} | ${v.claimed}/${v.quota} klaim | ${v.durationMs/3600000} jam | ${status(v)}`).join('\n');
   if(b.hasAttribute('data-copy-report')){try{await navigator.clipboard.writeText(report());toast('Laporan disalin.');}catch{detail(`<label for="copy-report">Salin laporan</label><textarea id="copy-report" rows="8" readonly>${esc(report())}</textarea>`);$('#copy-report').select();}}
   if(b.hasAttribute('data-export-report')){const cell=v=>'"'+String(v).replaceAll('"','""')+'"',csv='Kode,Nama,Klaim,Kuota,Status\n'+state.issuances.map(v=>[v.code,v.name,v.claimed,v.quota,status(v)].map(cell).join(',')).join('\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='voucher-busipit.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
   if(b.hasAttribute('data-open-gift'))location.href='index.html';
  }catch(e){toast(e.message);}
 });
 fields();$('[data-generate-demo]').disabled=true;
 const initialEpoch=connectionEpoch,initialStart=performance.now();
 const initialTimer=setTimeout(()=>{if(initialEpoch===connectionEpoch&&requestSequence===0)connection('slow');},4000);
 window.BusipitVouchers.ready.then(async session=>{if(initialEpoch===connectionEpoch&&requestSequence===0)connection(performance.now()-initialStart>=4000?'slow':'connected');if(session.authenticated){if(session.admin){state=session.admin;render();}else await reload();$('[data-admin-login]').hidden=true;$('[data-admin-shell]').hidden=false;simulate();}}).catch(e=>{if(initialEpoch===connectionEpoch&&requestSequence===0&&e.name!=='AbortError')connection('disconnected');toast(e.message);}).finally(()=>clearTimeout(initialTimer));
});
