import assert from 'node:assert/strict';
import {createDatabase} from '../backend/voucher-db.mjs';
import {createService} from '../backend/voucher-service.mjs';
import {createApi} from '../backend/voucher-api.mjs';
import { promises as fs } from 'node:fs';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../', import.meta.url)), out=path.join(root,'.data','ui-test-results');
execFileSync(process.execPath, [path.join(root,'build.js')], {cwd:root,stdio:'inherit'});
await fs.mkdir(out,{recursive:true});
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'dimsum-storefront-'));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const profileFilter = process.argv.find(arg => arg.startsWith('--profiles='))?.slice(11).split(',');
let variant=false;
const voucherDatabase=await createDatabase({localPath:path.join(profile,'test-vouchers')});
const voucherApi=createApi({service:createService(voucherDatabase),env:{VOUCHER_SESSION_SECRET:'isolated-ui-test-key-at-least-32-characters'}});
const server=createServer(async(req,res)=>{try{if(req.url.startsWith('/api/vouchers')){let body='';for await(const chunk of req)body+=chunk;const response=await voucherApi(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,...(body?{body}:{})}));res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;}const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);let data=await fs.readFile(path.join(root,'dist',pathname==='/'?'index.html':pathname));if(variant && pathname==='/js/data.js'){data=Buffer.from(data.toString().replace('window.DIMSUM_DATA =',`products.splice(0, products.length, ...products.filter(p => !['siomay-jamur', 'tahu-bom'].includes(p.id)));products.find(p=>p.id==='rasa-ayam').price=41000;products.push({id:'test-varian',name:'Menu Uji Baru',price:12000,image:'assets/optimized/produk-placeholder.svg'});window.DIMSUM_DATA =`));}res.writeHead(200,{'Content-Type':mime[path.extname(pathname)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin=`http://127.0.0.1:${server.address().port}`;
let executable;
for(const name of ['chromium','chromium-browser','google-chrome','brave']){try{executable=execFileSync('which',[name],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();break;}catch{}}
assert.ok(executable);
const child=spawn(executable,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'});
let socket;const checks=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check){for(let i=0;i<150;i++){const result=await check();if(result)return result;await wait(100);}throw Error('Timed out');}
try{
const port=await until(async()=>{try{return Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{return false;}});
const info=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();
socket=new WebSocket(info.webSocketDebuggerUrl);await new Promise(r=>socket.addEventListener('open',r,{once:true}));
let id=0;const pending=new Map(),errors=[];
socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const task=pending.get(message.id);pending.delete(message.id);message.error?task.reject(Error(message.error.message)):task.resolve(message.result);}else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails);});
const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const requestId=++id;pending.set(requestId,{resolve,reject});socket.send(JSON.stringify({id:requestId,method,params,sessionId}));});
for(const [name,width,height,mobile] of [['desktop',1440,1000,false],['laptop',1024,800,false],['small-tablet',600,960,true],['tablet',768,1024,true],['mobile',390,844,true],['small-mobile',320,740,true],['landscape',844,390,true]]){
 if (profileFilter && !profileFilter.includes(name)) continue;
 const {targetId}=await call('Target.createTarget',{url:'about:blank'});
 const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
 const evaluate=async(expression)=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
 await call('Runtime.enable',{},sessionId);await call('Page.enable',{},sessionId);
 await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile},sessionId);
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
 if(mobile)await call('Emulation.setTouchEmulationEnabled',{enabled:true},sessionId);
 const navigate=async(page)=>{await call('Page.navigate',{url:`${origin}/${page}`},sessionId);await until(()=>evaluate(`location.pathname===${JSON.stringify("/"+page)} && document.readyState!=='loading' && typeof dimsumIcon==='function' && !!document.querySelector('.cart-link svg')`));};
 const shot=async(label,selector)=>{await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'});new Promise(r=>setTimeout(r,300))`);const data=await call('Page.captureScreenshot',{format:'png'},sessionId);await fs.writeFile(path.join(out,`${name}-${label}.png`),Buffer.from(data.data,'base64'));};
 const assertLayout=async(label)=>{
  const state=await evaluate(`(() => {
   const visible=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden';};
   const misaligned=Array.from(document.querySelectorAll('.feature-card__icon,.contact-icon,.icon-button,.quantity-control button,.cart-empty__icon,.payment-card__icon,.order-step__icon,.order-payment__icon')).filter(visible).map(el=>{const svg=el.querySelector('svg');if(!svg)return null;const a=el.getBoundingClientRect(),b=svg.getBoundingClientRect();return {selector:el.className,dx:Math.abs(a.left+a.width/2-b.left-b.width/2),dy:Math.abs(a.top+a.height/2-b.top-b.height/2)};}).filter(x=>x&&(x.dx>1||x.dy>1));
   const clipped=Array.from(document.querySelectorAll('.contact-row,.contact-copy,.menu-preview li,.mini-cart__toggle,.mini-cart-item__content,.mini-cart-item__actions,.product-card__topline,.product-card__composition,.payment-items li,.payment-total,.order-step')).filter(visible).filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>({class:el.className,width:el.clientWidth,scroll:el.scrollWidth}));
   const badgeProblems=Array.from(document.querySelectorAll('.product-quantity-badge')).filter(visible).map(badge=>{const frame=badge.closest('.product-card__media').getBoundingClientRect(),q=badge.getBoundingClientRect(),best=badge.parentElement.querySelector('.product-badge')?.getBoundingClientRect();return {text:badge.textContent,outside:q.left<frame.left||q.right>frame.right||q.top<frame.top||q.bottom>frame.bottom,topOffset:Math.abs(q.top-frame.top-8),rightOffset:Math.abs(frame.right-q.right-8),overlap:!!best&&best.right+6>q.left,uneven:!!best&&Math.abs(best.height-q.height)>1,textOffCenter:Array.from(badge.children).some(child=>{const r=child.getBoundingClientRect();return Math.abs(r.top+r.height/2-q.top-q.height/2)>1;}),wrongSize:Math.abs(q.width-46)>.5||Math.abs(q.height-26)>.5};}).filter(b=>b.outside||b.topOffset>.5||b.rightOffset>.5||b.overlap||b.uneven||b.textOffCenter||b.wrongSize);
   const popup=document.querySelector('.mini-cart');const r=popup&&!popup.hidden?popup.getBoundingClientRect():null;
   return {overflow:document.documentElement.scrollWidth>innerWidth+1,misaligned,clipped,badgeProblems,popup:r?{top:r.top,bottom:r.bottom}:null};
  })()`);
  assert.equal(state.overflow,false,`${name}/${label}: overflow`);assert.deepEqual(state.misaligned,[],`${name}/${label}: icons not centered`);assert.deepEqual(state.clipped,[],`${name}/${label}: clipped content`);assert.deepEqual(state.badgeProblems,[],`${name}/${label}: quantity badge placement`);if(state.popup){assert.ok(state.popup.top>=0,`${name}/${label}: popup too tall`);assert.ok(state.popup.bottom<=height+1);}
 };
 await navigate('index.html');
 await evaluate("localStorage.removeItem('busipitPendingOrder');localStorage.removeItem('busipitVoucherCheckout');sessionStorage.removeItem('dimsumBusipitPendingOrderV1');localStorage.removeItem('dimsumBusipitCartV1');dispatchEvent(new StorageEvent('storage',{key:'dimsumBusipitCartV1'}))");
 assert.equal(await evaluate("document.querySelector('.mini-cart').hidden"),true);
 assert.equal(await evaluate("document.body.textContent.includes('Produk Unggulan')"),false);
 assert.equal(await evaluate("document.querySelectorAll('[data-featured-products] .product-badge').length"),6);
 assert.equal(await evaluate("document.querySelector('[data-featured-products] .product-badge').textContent"),'Best Seller');
 assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-featured-products] [data-add-product]')).slice(0,6).map(el=>el.dataset.addProduct)"),['rasa-ayam','siomay-keju','rasa-crab','udang-keju','bola-keju','mix']);
 const menu=await evaluate("Array.from(document.querySelectorAll('[data-menu-list] li')).map(el=>el.textContent)");assert.equal(menu.length,39);assert.ok(menu.some(s=>s.includes('Tahu Bom')));assert.ok(menu.some(s=>s.replace(/\s/g,'').includes('Rp29.000')));
 await evaluate("document.querySelector('[data-menu-search]\').value='udang';document.querySelector('[data-menu-search]\').dispatchEvent(new Event('input',{bubbles:true}))");assert.equal(await evaluate("document.querySelectorAll('[data-menu-list] li').length"),5);
 await evaluate("document.querySelector('[data-menu-search]\').value='';document.querySelector('[data-menu-search]\').dispatchEvent(new Event('input',{bubbles:true}))");
 const expectedColumns = width>=1200 ? 5 : width>=768 ? 4 : width>=576 ? 3 : 2;
 const cardGeometry=await evaluate("Array.from(document.querySelectorAll('[data-featured-products] .product-card')).map(el=>{const r=el.getBoundingClientRect();const button=el.querySelector('[data-add-product]\').getBoundingClientRect();return {top:r.top,left:r.left,height:r.height,buttonHeight:button.height};})");
 assert.equal(cardGeometry.filter(c=>Math.abs(c.top-cardGeometry[0].top)<1).length,expectedColumns,'products per row');
 const expectedCount=Math.ceil(9/expectedColumns)*expectedColumns;
 assert.equal(cardGeometry.length,expectedCount,'featured products fill complete rows');
 assert.equal(cardGeometry.filter(c=>Math.abs(c.top-cardGeometry.at(-1).top)<1).length,expectedColumns,'last row is full');
 const featuredIds=await evaluate("Array.from(document.querySelectorAll('[data-featured-products] [data-add-product]')).map(el=>el.dataset.addProduct)");
 assert.equal(new Set(featuredIds).size,featuredIds.length,'no duplicate featured products');
 assert.ok(featuredIds.slice(6).every(id=>!['rasa-ayam','siomay-keju','rasa-crab','udang-keju','bola-keju','mix'].includes(id)),'random choices exclude Best Seller');
 if(width<576)assert.ok(cardGeometry.every(c=>c.height<365),'phone cards should stay compact: '+JSON.stringify(cardGeometry));
 assert.ok(cardGeometry.every(c=>c.buttonHeight>=44),'add buttons remain easy to tap');
 const assertIngredients=async()=>{
  const ingredients=await evaluate("Array.from(document.querySelectorAll('.product-card')).map(card=>{const id=card.querySelector('[data-add-product]\').dataset.addProduct;const product=DIMSUM_DATA.products.find(p=>p.id===id);const text=card.querySelector('.product-card__composition,.payment-items li,.payment-total,.order-step');return {quantity:product.quantity||null,quantityText:card.querySelector('.product-quantity-badge')?.textContent.trim().toLowerCase().replace(/\\s+/g,' ')||null,expected:product.composition ? 'Bahan: '+product.composition : product.description||null,text:text?.textContent||null,visible:!!text&&text.getBoundingClientRect().height>0&&getComputedStyle(text).visibility==='visible',disclosure:!!card.querySelector('details')};})");
  for(const item of ingredients){assert.equal(item.disclosure,false);if(item.quantity)assert.equal(item.quantityText,item.quantity);if(item.expected){assert.equal(item.text,item.expected);assert.equal(item.visible,true);}else{assert.equal(item.text,null);}}
 };
 await assertIngredients();
 await assertLayout('home-empty');
 if(["desktop","tablet","mobile","small-mobile"].includes(name))await shot("order-guide","#cara-pesan");
 if(["desktop","mobile","small-mobile"].includes(name))await shot("quantity-badges","[data-featured-products] .product-card");
 if(['desktop','mobile','tablet','small-tablet','small-mobile'].includes(name)){await shot('home','[data-featured-products]');await shot('halal','.halal-panel');await shot('menu','.menu-panel');}
 await evaluate("document.querySelector('[data-featured-products] [data-add-product=\"rasa-ayam\"]\').click();document.querySelector('[data-featured-products] [data-add-product=\"rasa-ayam\"]\').click();document.querySelector('[data-featured-products] [data-add-product=\"udang-keju\"]\').click()");
 assert.equal(await evaluate("document.querySelector('.mini-cart').hidden"),false);assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),false);
 assert.equal(await evaluate("document.querySelector('[data-mini-count]\').textContent"),'2 jenis · 3 pack');assert.match(await evaluate("document.querySelector('[data-mini-total]\').textContent.replace(/\\s/g,'')"),/Rp113\.000/);
 const cartBarHeight=await evaluate("document.querySelector('[data-mini-toggle]\').getBoundingClientRect().height");assert.ok(cartBarHeight>=44&&cartBarHeight<=58,'cart bar stays compact and tappable');
 assert.match(await evaluate("document.querySelector('[data-product-selection=\"rasa-ayam\"]\').textContent"),/2 di keranjang/);
 await evaluate("const button=document.querySelector('.mini-cart [data-quantity-action=\"increase\"][data-product-id=\"rasa-ayam\"]');button.focus();button.click()");
 assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),false);assert.equal(await evaluate("document.activeElement.dataset.productId"),'rasa-ayam');assert.match(await evaluate("document.querySelector('[data-mini-total]\').textContent.replace(/\\s/g,'')"),/Rp150\.000/);
 await assertLayout('popup');
 if(['desktop','mobile','small-mobile','landscape'].includes(name)){const data=await call('Page.captureScreenshot',{format:'png'},sessionId);await fs.writeFile(path.join(out,`${name}-popup.png`),Buffer.from(data.data,'base64'));}
 await evaluate("document.querySelector('[data-mini-close]\').click()");assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),true);assert.equal(await evaluate("document.activeElement.hasAttribute('data-mini-toggle')"),true);
 await evaluate("document.querySelector('[data-mini-toggle]\').click();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),true);
 await evaluate("document.querySelector('[data-mini-toggle]\').click();document.querySelector('h1').click()");assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),true);
 if(name==='desktop'){
  for(const resizeWidth of [390,575,576,767,768,1199,1200,1440]){
   const columns=resizeWidth>=1200?5:resizeWidth>=768?4:resizeWidth>=576?3:2;
   const count=Math.ceil(9/columns)*columns;
   await call('Emulation.setDeviceMetricsOverride',{width:resizeWidth,height,deviceScaleFactor:1,mobile:false},sessionId);
   await until(()=>evaluate(`document.querySelectorAll('[data-featured-products] .product-card').length===${count}`));
   const ids=await evaluate("Array.from(document.querySelectorAll('[data-featured-products] [data-add-product]')).map(el=>el.dataset.addProduct)");
   const sharedCount=Math.min(ids.length,featuredIds.length);
   assert.equal(new Set(ids).size,count);assert.deepEqual(ids.slice(0,sharedCount),featuredIds.slice(0,sharedCount),'resize preserves choices');
   const lastRowCount=await evaluate("(() => {const cards=Array.from(document.querySelectorAll('[data-featured-products] .product-card'));const lastTop=cards.at(-1).getBoundingClientRect().top;return cards.filter(el=>Math.abs(el.getBoundingClientRect().top-lastTop)<1).length;})()");
   assert.equal(lastRowCount,columns,'last row stays full after resize');
   assert.match(await evaluate("document.querySelector('[data-product-selection=\"rasa-ayam\"]\').textContent"),/3 di keranjang/);
   await assertLayout('resized-'+resizeWidth);
  }
  console.log('PASS responsive rows: 8 widths and breakpoints, stable unique choices and cart selection');
 }
 for(const id of ['sosis-solo','triangelkocoi']) assert.equal(await evaluate(`document.querySelector('[data-menu-list] [data-add-product="${id}"]\').disabled`),false);
 assert.equal(await evaluate('document.querySelector(\'[data-menu-list] [data-add-product="bola-ikan"]\').disabled'),true);
 await evaluate('document.querySelector(\'[data-menu-list] [data-add-product="bola-ikan"]\').dispatchEvent(new MouseEvent("click",{bubbles:true}))');
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).some(i=>i.id==='bola-ikan')"),false);
 assert.match((await evaluate("document.querySelector('[data-starting-price]\').textContent")).replace(/\s/g,''),/Rp15\.000/);
 await navigate('katalog.html');assert.equal(await evaluate("document.querySelector('.mini-cart').hidden"),false);assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),true);
 assert.equal(await evaluate("document.querySelectorAll('[data-product-grid] .product-card').length"),39);
 assert.equal(await evaluate("document.querySelector('[data-result-count]\').textContent"),'39 produk ditemukan');
 const photos=await evaluate("(async()=>{const images=Array.from(document.querySelectorAll('[data-product-grid] img'));for(const img of images)img.loading='eager';return Promise.all(images.map(async img=>{try{await img.decode();return {id:img.closest('.product-card').querySelector('[data-add-product]\').dataset.addProduct,ok:img.naturalWidth>0&&img.naturalHeight>0,src:img.getAttribute('src')};}catch{return {id:img.alt,ok:false,src:img.getAttribute('src')};}}));})()");
 assert.ok(photos.every(photo=>photo.ok),'all product images decode: '+JSON.stringify(photos.filter(photo=>!photo.ok)));
 assert.equal(photos.filter(photo=>photo.src.startsWith('assets/optimized/products/')&&photo.src.endsWith('-800.webp')).length,38);
 const imageFrames=await evaluate("Array.from(document.querySelectorAll('[data-product-grid] img')).map(img=>{const frame=img.closest('.product-card__media');const scale=Math.max(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);return {src:img.getAttribute('src'),fits:Math.abs(img.clientWidth-frame.clientWidth)<=1&&Math.abs(img.clientHeight-frame.clientHeight)<=1,fit:getComputedStyle(img).objectFit,position:getComputedStyle(img).objectPosition,fills:img.naturalWidth*scale>=frame.clientWidth-1&&img.naturalHeight*scale>=frame.clientHeight-1};})");
 assert.ok(imageFrames.every(frame=>frame.fits&&frame.fit==='cover'&&frame.position==='50% 50%'&&frame.fills),'every catalog photo fills its frame proportionally: '+JSON.stringify(imageFrames.filter(frame=>!frame.fits||frame.fit!=='cover'||!frame.fills)));
 assert.deepEqual(photos.filter(photo=>photo.src.endsWith('.svg')).map(photo=>photo.id),['risoles']);
 const expandedIds=await evaluate("DIMSUM_DATA.products.filter(product=>product.sourceImage.endsWith('-expand.png')).map(product=>product.id)");
 assert.equal(expandedIds.length,12);
 const expandedFrames=await evaluate("(async()=>{const images=Array.from(document.querySelectorAll('[data-product-grid] img')).filter(img=>DIMSUM_DATA.products.find(p=>p.id===img.closest('.product-card').querySelector('[data-add-product]').dataset.addProduct).sourceImage.endsWith('-expand.png'));return Promise.all(images.map(async img=>{const bitmap=await createImageBitmap(await (await fetch(img.currentSrc)).blob());const result={src:img.getAttribute('src'),ratio:bitmap.width/bitmap.height,frameRatio:img.parentElement.clientWidth/img.parentElement.clientHeight};bitmap.close();return result;}));})()");
 assert.ok(expandedFrames.every(img=>Math.abs(img.ratio-50/41)<.003&&Math.abs(img.ratio-img.frameRatio)<.02),'approved landscape photos fill their card frames: '+JSON.stringify(expandedFrames));
 const catalogNames=await evaluate("Object.fromEntries(DIMSUM_DATA.products.map(p=>[p.id,p.name]))");
 for(const [id,correctName] of Object.entries({'siomay-sakuran':'Siomay Sakura','siomay-nory':'Siomay Nori','lumpia-nory':'Lumpia Nori','shushi-nori':'Sushi Nori','pangsit-tengiri':'Pangsit Tenggiri','crispy-delly':'Crispy Delly','xiao-long-bao':'Xiao Long Bao','mozzarella':'Mozzarella','triangelkocoi':'Triangelkocoi'}))assert.equal(catalogNames[id],correctName);
 const priceText = await evaluate("Object.fromEntries(Array.from(document.querySelectorAll('[data-product-grid] .product-card')).map(card=>[card.querySelector('[data-add-product]\').dataset.addProduct,card.querySelector('.product-card__topline strong').textContent]))");
 for (const id of ['bola-ikan','triangelkocoi','bola-rambutan','mozzarella','siomay-udang']) assert.match(priceText[id].replace(/\s/g,''), /Rp37\.000/);
 assert.match(priceText['sosis-solo'].replace(/\s/g,''), /Rp15\.000/);
 assert.match(priceText['risoles'].replace(/\s/g,''), /Rp25\.000/);
 const flavorsConfigured = await evaluate("DIMSUM_DATA.products.find(p=>p.id==='risoles').variants.length>0");
 assert.equal(await evaluate('document.querySelector(\'[data-add-product="risoles"]\').disabled'), !flavorsConfigured);
 // A future product priced at zero is unavailable independently of the production flag.
 await evaluate("DIMSUM_DATA.products.find(p=>p.id==='bola-rambutan').price=0;document.querySelector('[data-product-search]\').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-add-product=\"bola-rambutan\"]\').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('[data-add-product=\"bola-rambutan\"]\').disabled"),true);
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).some(item=>item.id==='bola-rambutan')"),false);
 await evaluate("DIMSUM_DATA.products.find(p=>p.id==='bola-rambutan').price=37000;document.querySelector('[data-product-search]\').dispatchEvent(new Event('input',{bubbles:true}))");
 const stoppedProduct = await evaluate(`(() => {const button=document.querySelector('[data-add-product="bola-ikan"]');const card=button.closest('.product-card');button.dispatchEvent(new MouseEvent('click',{bubbles:true}));return {disabled:button.disabled,label:button.textContent.trim(),filter:getComputedStyle(card.querySelector('img')).filter,selected:JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).some(i=>i.id==='bola-ikan')};})()`);
 assert.deepEqual(stoppedProduct,{disabled:true,label:'Belum tersedia',filter:'grayscale(1)',selected:false});
 await evaluate('document.querySelector("#product-search").value="wansui";document.querySelector("#product-search").dispatchEvent(new Event("input",{bubbles:true}))');
 assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("[data-add-product]")).map(b=>b.dataset.addProduct)'),['siomay-nory','siomay-sakuran']);
 await evaluate('document.querySelector("[data-clear-search]").click()');
 if(['mobile','small-mobile','desktop'].includes(name))await shot('unavailable','[data-add-product="bola-ikan"]');
 await assertIngredients();await assertLayout('catalog-all');
 if(width<576){const oversizedCards=await evaluate("Array.from(document.querySelectorAll('[data-product-grid] .product-card')).map(card=>({id:card.querySelector('[data-add-product]').dataset.addProduct,height:card.getBoundingClientRect().height})).filter(card=>card.height>=365)");assert.deepEqual(oversizedCards,[],'catalog cards too tall: '+JSON.stringify(oversizedCards));}

 if(['desktop','mobile','tablet','small-tablet','small-mobile'].includes(name))await shot('catalog','[data-product-grid]');
 if(name==='desktop'){
  await evaluate('scrollTo({top:0,behavior:"instant"})');
  const clips=await evaluate("(() => {const grid=document.querySelector('[data-product-grid]').getBoundingClientRect(),cards=Array.from(document.querySelectorAll('[data-product-grid] .product-card'));return [0,10,20,30].map(start=>{const first=cards[start].getBoundingClientRect(),last=cards[Math.min(start+9,cards.length-1)].getBoundingClientRect();return {x:grid.left+scrollX,y:first.top+scrollY,width:grid.width,height:last.bottom-first.top,scale:1};});})()");
  for(let i=0;i<clips.length;i++){const capture=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:clips[i]},sessionId);await fs.writeFile(path.join(out,`desktop-photo-audit-${i+1}.png`),Buffer.from(capture.data,'base64'));}
 }
 if(name==='mobile')for(const id of ['kuotie','pangsit-wonton','lumpia-samosa'])await shot('photo-'+id,`[data-add-product="${id}"]`);

 await evaluate("document.querySelector('#product-search').value='udang';document.querySelector('#product-search').dispatchEvent(new Event('input',{bubbles:true}))");assert.equal(await evaluate("document.querySelectorAll('[data-product-grid] [data-add-product]\').length"),5);assert.match(await evaluate("document.querySelector('[data-product-selection=\"udang-keju\"]\').textContent"),/1 di keranjang/);await assertLayout('catalog');
 await navigate('contact.html');await assertLayout('contact');
 assert.equal(await evaluate("document.querySelectorAll('.contact-row').length"),3);
 assert.equal(await evaluate("document.querySelectorAll('.contact-copy div').length"),0);
 assert.ok(await evaluate("document.querySelector('.map-card iframe').src.includes('-7.173804%2C112.615928')"));
 if(['desktop','mobile','tablet'].includes(name)){await shot('contact','.contact-grid');await shot('map','.map-card');}
 await navigate('cart.html');assert.equal(await evaluate("!!document.querySelector('.mini-cart')"),false);assert.equal(await evaluate("document.querySelectorAll('[data-cart-list] .cart-item').length"),2);await assertLayout('cart');
 const cartContents=await evaluate("Array.from(document.querySelectorAll('.cart-item')).map(card=>({id:card.querySelector('[data-product-id]').dataset.productId,text:card.querySelector('.cart-item__heading p').textContent}))");
 assert.ok(cartContents.find(item=>item.id==='rasa-ayam').text.startsWith('1 pack isi 20 · '));
 assert.ok(cartContents.find(item=>item.id==='udang-keju').text.startsWith('1 pack isi 15 · '));
 if(['desktop','mobile'].includes(name))await shot('cart','.cart-layout');
 // QRIS payment is a separate step; no upload is collected on the data form.
 const checkoutCart=await evaluate("localStorage.getItem('dimsumBusipitCartV1')");
 const checkoutTotal=await evaluate("document.querySelector('[data-cart-total]').textContent");
 await navigate('pembayaran.html');
 assert.equal(await evaluate("document.querySelector('[data-payment-empty]').hidden"),false);
 assert.equal(await evaluate("document.querySelector('[data-payment-content]').hidden"),true);
 await navigate('cart.html');
 assert.deepEqual(await evaluate("Array.from(document.querySelector('#payment').options).map(o=>o.value)"),['QRIS','COD']);
 assert.equal(await evaluate("!!document.querySelector('#payment-proof')"),false);
 assert.ok(await evaluate("(async()=>{const img=document.querySelector('.payment-method__logo');await img.decode();return img.getBoundingClientRect().width>0 && getComputedStyle(document.querySelector('#payment')).color==='rgba(0, 0, 0, 0)';})()"),'QRIS logo replaces the selected text');
 if(['desktop','mobile','small-mobile'].includes(name))await shot('payment-method','.payment-method');
 await evaluate("(()=>{const f=document.querySelector('[data-checkout-form]');f.elements.customerName.value='Pelanggan Uji';f.elements.customerPhone.value='08000000000';f.elements.address.value='Alamat uji';f.elements.note.value='Catatan uji';f.requestSubmit();})()");
 await until(()=>evaluate("location.pathname.endsWith('/pembayaran.html') && document.readyState==='complete' && document.querySelector('[data-payment-content]')?.hidden===false"));
 assert.equal(await evaluate("!!document.querySelector('.mini-cart')"),false);
 assert.equal(await evaluate("document.querySelector('[data-payment-total]').textContent"),checkoutTotal);
 assert.equal(await evaluate("document.querySelectorAll('.payment-items li').length"),2);
 assert.equal(await evaluate("document.querySelector('#payment-proof').required"),false);
 const paymentQR=await evaluate("(async()=>{const img=document.querySelector('.payment-qris__image img');await img.decode();const r=img.getBoundingClientRect();return {src:img.getAttribute('src'),ratio:r.width/r.height,naturalRatio:img.naturalWidth/img.naturalHeight};})()");
 assert.equal(paymentQR.src,'assets/Pembayaran/QRIS.jpeg');assert.ok(Math.abs(paymentQR.ratio-paymentQR.naturalRatio)<.01,'QRIS keeps original proportions');
 await assertLayout('payment');
 if(['desktop','tablet','mobile','small-mobile'].includes(name)){await shot('payment-qris','.payment-qris');await shot('payment-confirmation','[data-payment-form]');}
 await navigate('pembayaran.html');
 await until(()=>evaluate("document.querySelector('[data-payment-content]').hidden===false"));
 assert.equal(await evaluate("document.querySelector('[data-payment-total]').textContent"),checkoutTotal,'payment survives reload');
 await evaluate("localStorage.setItem('dimsumBusipitCartV1','[]');dispatchEvent(new StorageEvent('storage',{key:'dimsumBusipitCartV1'}))");
 assert.equal(await evaluate("document.querySelector('[data-payment-total]').textContent"),checkoutTotal,'later cart edits cannot change the displayed payment order');
 await evaluate("window.__testPaymentWA=[];window.open=url=>{__testPaymentWA.push(url);return {opener:null};};document.querySelector('[data-payment-form]').requestSubmit()");
 await until(()=>evaluate("__testPaymentWA.length===1"));
 assert.equal(await evaluate("__testPaymentWA.length"),1,'QRIS allows confirmation without optional proof');
 assert.ok(await evaluate("new URL(__testPaymentWA[0]).searchParams.get('text').includes('Pelanggan Uji')"));
 assert.ok(await evaluate("new URL(__testPaymentWA[0]).searchParams.get('text').replace(/\\s/g,'').includes(('Total Produk: '+document.querySelector('[data-payment-total]').textContent).replace(/\\s/g,''))"));
 await evaluate(`localStorage.setItem('dimsumBusipitCartV1',${JSON.stringify(checkoutCart)})`);
 await navigate('cart.html');
 assert.equal(await evaluate("document.querySelector('#customer-name').value"),'Pelanggan Uji','back/edit preserves customer data');
 assert.equal(await evaluate("document.querySelector('[data-checkout-button]').disabled"),false);
 await evaluate("window.__testCOD=[];window.open=url=>{__testCOD.push(url);return {opener:null};};document.querySelector('#payment').value='COD';document.querySelector('#payment').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-checkout-form]').requestSubmit()");
 await until(()=>evaluate("__testCOD.length===1"));
 assert.equal(await evaluate("__testCOD.length"),1);assert.equal(await evaluate("location.pathname.endsWith('/cart.html')"),true,'COD goes directly to WA');
 assert.ok(await evaluate("new URL(__testCOD[0]).searchParams.get('text').includes('Pembayaran: COD')"));
 assert.equal(await evaluate("sessionStorage.getItem('dimsumBusipitPendingOrderV1')"),null);
 await navigate('index.html');await evaluate("document.querySelector('[data-mini-toggle]\').click();document.querySelector('.mini-cart [data-remove-product=\"udang-keju\"]\').click()");assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),false);
 await evaluate("document.querySelector('.mini-cart [data-remove-product=\"rasa-ayam\"]\').click()");assert.equal(await evaluate("document.querySelector('.mini-cart').hidden"),true);assert.equal(await evaluate("document.querySelector('[data-product-selection=\"rasa-ayam\"]\').textContent"),'');
 await evaluate("document.querySelector('[data-menu-list] [data-add-product=\"keichak\"]\').click()");assert.equal(await evaluate("document.querySelector('.mini-cart__panel').hidden"),false);
 await evaluate("document.querySelector('.mini-cart [data-quantity-action=\"decrease\"]\').click()");assert.equal(await evaluate("document.querySelector('.mini-cart').hidden"),true);
 if(width<992){await evaluate("document.querySelector('[data-nav-toggle]\').click()");assert.equal(await evaluate("document.querySelector('[data-nav-menu]\').classList.contains('is-open')"),true);await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");assert.equal(await evaluate("document.body.classList.contains('nav-open')"),false);}
 await evaluate("localStorage.setItem('dimsumBusipitCartV1',JSON.stringify(DIMSUM_DATA.products.map(p=>({id:p.id,qty:99}))));dispatchEvent(new StorageEvent('storage',{key:'dimsumBusipitCartV1'}))");
 await assertLayout('full-cart-99-packets');
 assert.equal(await evaluate("document.querySelectorAll('.mini-cart-item').length"),37);
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).length"),37);
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).some(item=>item.id==='risoles')"),false);
 await evaluate("document.querySelector('.mini-cart [data-quantity-action=\"increase\"]\').click()");
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1'))[0].qty"),99);
 await evaluate("localStorage.removeItem('dimsumBusipitCartV1');dispatchEvent(new StorageEvent('storage',{key:'dimsumBusipitCartV1'}))");
 if(name==='desktop') {
  const secondTarget = await call('Target.createTarget',{url:origin+'/katalog.html'});
  const secondSession = await call('Target.attachToTarget',{targetId:secondTarget.targetId,flatten:true});
  await call('Runtime.enable',{},secondSession.sessionId);
  await until(async()=>{const r=await call('Runtime.evaluate',{expression:"document.readyState==='complete' && !!document.querySelector('.mini-cart')",returnByValue:true},secondSession.sessionId);return r.result.value;});
  await call('Runtime.evaluate',{expression:"localStorage.setItem('dimsumBusipitCartV1',JSON.stringify([{id:'rasa-ayam',qty:2}]))",returnByValue:true},secondSession.sessionId);
  await until(()=>evaluate("!document.querySelector('.mini-cart').hidden && document.querySelector('[data-mini-count]\').textContent==='1 jenis · 2 pack'"));
  await call('Runtime.evaluate',{expression:"localStorage.removeItem('dimsumBusipitCartV1')",returnByValue:true},secondSession.sessionId);
  await until(()=>evaluate("document.querySelector('.mini-cart').hidden"));
  await call('Target.closeTarget',{targetId:secondTarget.targetId});
  console.log('PASS cart synchronized across two real browser tabs');
 }
 // Actual configured flavors must keep independent quantities through reload/checkout.
 await navigate('index.html');
 await evaluate('document.querySelector(\'[data-menu-list] [data-add-product="risoles"]\').click()');
 assert.equal(await evaluate('document.querySelector("[data-variant-dialog]").open'),true);
 await evaluate('document.querySelector("[data-variant-close]").click()');
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')||'[]\').length"),0,'cancel does not add');
 await navigate('katalog.html');
 for (const flavor of ['Ragout Creamy','Ayam Spicy Lava','Ragout Creamy']) {
  await evaluate('document.querySelector(\'[data-add-product="risoles"]\').click()');
  await evaluate(`document.querySelector('[name="variant"][value="${flavor}"]\').click()`);
  await assertLayout('flavor-dialog');
  if(flavor==='Ragout Creamy'&&['desktop','mobile','small-mobile'].includes(name))await shot('flavor-dialog','[data-variant-dialog]');
  await evaluate('document.querySelector("[data-variant-form]").requestSubmit()');
 }
 assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1'))"),[{id:'risoles',qty:2,variant:'Ragout Creamy'},{id:'risoles',qty:1,variant:'Ayam Spicy Lava'}]);
 assert.match(await evaluate('document.querySelector(\'[data-product-selection="risoles"]\').textContent'),/3 di keranjang/);
 await navigate('cart.html');
 assert.equal(await evaluate('document.querySelectorAll(".cart-item").length'),2);
 assert.ok(await evaluate("Array.from(document.querySelectorAll('.cart-item__heading p')).every(element=>element.textContent.startsWith('1 pack isi 5 · '))"),'each Risoles flavor shows five pieces per package');
 assert.match((await evaluate('document.querySelector("[data-cart-total]").textContent')).replace(/\s/g,''),/Rp75\.000/);
 await evaluate("(()=>{const f=document.querySelector('[data-checkout-form]');f.elements.customerName.value='Uji Risoles';f.elements.customerPhone.value='08000000000';const pickup=f.querySelector('[name=pickup][value=pickup]');pickup.checked=true;pickup.dispatchEvent(new Event('change',{bubbles:true}));f.requestSubmit();})()");
 await until(()=>evaluate("location.pathname.endsWith('/pembayaran.html') && document.readyState==='complete' && document.querySelector('[data-payment-content]')?.hidden===false"));
 assert.match((await evaluate("document.querySelector('[data-payment-total]').textContent")).replace(/\s/g,''),/Rp75\.000/);
 assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.payment-items li > span > strong')).map(el=>el.textContent)"),['Risoles — Ragout Creamy','Risoles — Ayam Spicy Lava']);
 assert.match(await evaluate("document.querySelector('[data-payment-shipping]').textContent"),/Tidak ada biaya pengiriman/);
 await assertLayout('payment-variants-pickup');
 await navigate('cart.html');
 assert.equal(await evaluate("document.querySelector('#customer-name').value"),'Uji Risoles');
 assert.equal(await evaluate("document.querySelector('#customer-address').required"),false);
 const lineKey='risoles:'+encodeURIComponent('Ayam Spicy Lava');
 await evaluate(`const button=document.querySelector('[data-quantity-action="increase"][data-product-id="${lineKey}"]');button.focus();button.click()`);
 assert.equal(await evaluate('document.activeElement.dataset.productId'),lineKey);
 assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).map(i=>i.qty)"),[2,2]);
 await evaluate(`document.querySelector('[data-remove-product="${lineKey}"]\').click()`);
 assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).map(i=>i.variant)"),['Ragout Creamy']);
 await evaluate("localStorage.removeItem('dimsumBusipitCartV1')");
 checks.push({profile:name,width,height,result:'pass'});console.log(`PASS ${name}: empty/nonempty popup, quantity/focus, remove, menu/search, Best Seller order, 5 pages, QRIS/COD flow, centered icons, no clipping`);
 await call('Target.closeTarget',{targetId});
}
variant=true;
const {targetId}=await call('Target.createTarget',{url:'about:blank'});const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
await call('Runtime.enable',{},sessionId);await call('Page.enable',{},sessionId);await call('Page.navigate',{url:`${origin}/index.html`},sessionId);
const evaluate=async(expression)=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
await until(()=>evaluate("document.readyState==='complete' && document.querySelectorAll('[data-menu-list] li').length===38"));
const names=await evaluate("Array.from(document.querySelectorAll('[data-menu-list] li')).map(el=>el.textContent)");assert.ok(names.some(s=>s.includes('Menu Uji Baru')));assert.ok(!names.some(s=>s.includes('Siomay Jamur')||s.includes('Tahu Bom')));assert.ok(names.find(s=>s.includes('Siomay Ayam')).replace(/\s/g,'').includes('Rp41.000'));
assert.ok((await evaluate("document.querySelector('[data-starting-price]\').textContent")).replace(/\s/g,'').includes('Rp12.000'));
await evaluate("document.querySelector('[data-menu-list] [data-add-product=\"test-varian\"]\').click()");assert.ok((await evaluate("document.querySelector('[data-mini-total]\').textContent")).replace(/\s/g,'').includes('Rp12.000'));
console.log('PASS menu data change: added/deleted products and updated price/count/minimum/checkout use current data');checks.push({scenario:'Data additions/deletions/prices',result:'pass'});
await call('Target.closeTarget',{targetId});
assert.deepEqual(errors,[]);console.log('No uncaught JavaScript errors.');await fs.writeFile(path.join(out,'report.json'),JSON.stringify({date:new Date().toISOString(),checks,errors,deviceNote:'Mobile is browser emulation, not a physical phone.'},null,2));
}finally{socket?.close();child.kill();await new Promise(r=>server.close(r));await voucherDatabase.close();await wait(300);await fs.rm(profile,{recursive:true,force:true});}
