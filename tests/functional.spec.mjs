import { test, expect, seed, fillCustomer, layout, screenshot, CART, ORDER } from './helpers.mjs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

test('navigation, direct URLs, empty states and search',async({page})=>{
  for(const file of ['index','katalog','contact','cart','pembayaran']){await page.goto('/'+file+'.html');await expect(page.locator('main')).toBeVisible();}
  await expect(page.locator('[data-payment-empty]')).toBeVisible();
  await page.getByRole('link',{name:'Kembali ke Keranjang',exact:true}).click();await expect(page.locator('[data-cart-empty]')).toBeVisible();
  await page.getByRole('link',{name:'Mulai Belanja'}).click();await expect(page.locator('[data-product-grid] .product-card')).toHaveCount(39);
  await page.locator('#product-search').fill('  mozzarella  ');await expect(page.locator('[data-product-grid] .product-card')).toHaveCount(2);
  await page.locator('#product-search').fill('<script>');await expect(page.locator('[data-empty-products]')).toBeVisible();
  await page.locator('[data-clear-search]').click();await expect(page.locator('[data-product-grid] .product-card')).toHaveCount(39);
  await expect(page.locator('[data-add-product="bola-ikan"]')).toBeDisabled();
});

test('mobile menu is hidden from keyboard when closed; Escape restores focus',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/index.html');
  expect(await page.locator('[data-nav-menu]').evaluate(el=>el.inert || getComputedStyle(el).visibility==='hidden')).toBe(true);
  await page.locator('[data-nav-toggle]').click();await expect(page.locator('[data-nav-toggle]')).toHaveAttribute('aria-expanded','true');
  await page.locator('.nav-link').first().focus();await page.keyboard.press('Escape');
  await expect(page.locator('[data-nav-toggle]')).toBeFocused();
  await page.locator('[data-nav-toggle]').click();await page.locator('.nav-link[href="katalog.html"]').click();await expect(page).toHaveURL(/katalog.html/);
});

test('cart, popup, Risoles flavors and keyboard dialog',async({page})=>{
  await page.goto('/katalog.html');await page.locator('[data-add-product="rasa-ayam"]').click();
  await expect(page.locator('.mini-cart__panel')).toBeVisible();await expect(page.locator('[data-mini-badge]')).toHaveText('1');
  await page.locator('[data-mini-close]').click();await page.locator('[data-add-product="risoles"]').click();
  const dialog=page.locator('[data-variant-dialog]');await expect(dialog).toBeVisible();
  await dialog.getByRole('radio',{name:'Ayam Spicy Lava'}).check();await dialog.getByRole('button',{name:'Tambah ke keranjang',exact:true}).click();
  await expect(dialog).not.toBeVisible();await page.locator('[data-mini-close]').click();
  await page.locator('[data-add-product="risoles"]').click();await page.keyboard.press('Escape');
  await expect(page.locator('[data-add-product="risoles"]')).toBeFocused();
  await page.goto('/cart.html');await expect(page.locator('.cart-item')).toHaveCount(2);await expect(page.locator('[data-cart-total]')).toContainText('62.000');
  await page.reload();await expect(page.locator('.cart-item')).toHaveCount(2);
  page.once('dialog',d=>d.dismiss());await page.locator('[data-clear-cart]').click();await expect(page.locator('.cart-item')).toHaveCount(2);
  page.once('dialog',d=>d.accept());await page.locator('[data-clear-cart]').click();await expect(page.locator('[data-cart-empty]')).toBeVisible();
});

test('invalid phone cannot proceed to payment',async({page})=>{
  await seed(page);await page.goto('/cart.html');await fillCustomer(page,'abc');
  await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/cart.html/);
  expect(await page.locator('#customer-phone').evaluate(el=>el.validity.valid)).toBe(false);
});

test('COD repeat taps open only one WhatsApp draft',async({page})=>{
  await seed(page);await page.goto('/cart.html');await fillCustomer(page);await page.locator('#payment').selectOption('COD');
  await expect(page.locator('.payment-method__logo')).not.toBeVisible();
  await page.evaluate(()=>{const f=document.querySelector('[data-checkout-form]');f.requestSubmit();f.requestSubmit();});
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);
  expect(await page.evaluate(()=>sessionStorage.getItem('dimsumBusipitPendingOrderV1'))).toBe(null);
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBeGreaterThan(0);
  const text=await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'));
  expect(text).toContain('COD');expect(text).toContain('113.000');expect(text).toContain('2 pack');
});

test('QRIS snapshot, optional proof, back/edit and safe customer text',async({page})=>{
  await seed(page);await page.goto('/cart.html');await fillCustomer(page);
  await page.locator('#customer-name').fill('<img src=x onerror=alert(1)>');
  await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);
  await expect(page.locator('[data-payment-customer]')).toContainText('<img');await expect(page.locator('[data-payment-customer] img')).toHaveCount(0);
  await expect(page.locator('.payment-qris__brand img')).toBeVisible();
  await page.reload();await expect(page.locator('[data-payment-content]')).toBeVisible();
  await page.evaluate(()=>localStorage.setItem('dimsumBusipitCartV1','[]'));
  await page.locator('[data-checkout-button]').click();
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBeGreaterThan(0);
  const text=await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'));
  expect(text).toContain('113.000');expect(text).toContain('Belum dilampirkan');
  await page.evaluate(()=>localStorage.setItem('dimsumBusipitCartV1',JSON.stringify([{id:'rasa-ayam',qty:2},{id:'udang-keju',qty:1}])));
  await page.locator('.payment-edit').click();await expect(page.locator('#customer-name')).toHaveValue('<img src=x onerror=alert(1)>');
});

test('actual upload/read/download; optional failure still continues to WhatsApp',async({page,request})=>{
  await seed(page,{order:true});await page.goto('/pembayaran.html');await expect(page.locator('[data-payment-content]')).toBeVisible();
  const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS2kAAAAASUVORK5CYII=','base64');
  await page.locator('#payment-proof').setInputFiles({name:'qa.png',mimeType:'image/png',buffer:photo});
  await expect(page.locator('[data-payment-proof-status]')).toContainText('siap');
  await page.locator('[data-checkout-button]').click();await expect(page.locator('[data-payment-proof-status]')).toContainText('berhasil');
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);
  const url=await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text').match(/http:\/\/[^\s]+\/proof\/[a-f0-9]{48}/)[0]);
  const response=await request.get(url);expect(response.status()).toBe(200);expect(await response.body()).toEqual(photo);
  const download=page.waitForEvent('download');await page.getByRole('link',{name:'Simpan QRIS'}).click();const file=await download;expect(file.suggestedFilename()).toBe('QRIS-Dimsum-Busipit.jpeg');expect(await file.failure()).toBe(null);
  await page.evaluate(()=>{sessionStorage.removeItem('dimsumBusipitPendingOrderV1');localStorage.removeItem('busipitPendingOrder');localStorage.removeItem('busipitVoucherCheckout');});
  await seed(page,{order:true});await page.goto('/pembayaran.html');await expect(page.locator('[data-payment-content]')).toBeVisible();await page.locator('#payment-proof').setInputFiles({name:'qa.png',mimeType:'image/png',buffer:photo});
  await page.route('**/api/payment-proofs',route=>route.fulfill({status:500,body:'Upload unavailable'}));
  page.once('dialog',d=>d.accept());await page.locator('[data-checkout-button]').click();
  await expect(page.locator('[data-payment-proof-status]')).toContainText('belum');
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);
  expect(await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'))).toContain('Mohon lampirkan');
  await expect(page.locator('[data-checkout-button]')).toBeEnabled();
});

test('blocked storage does not throw or report a successful cart addition',async({page})=>{
  await page.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('Blocked','SecurityError');};});
  await page.goto('/katalog.html');await page.locator('[data-add-product="rasa-ayam"]').click();
  await expect(page.locator('[data-toast]')).toContainText('belum bisa disimpan');
  await expect(page.locator('.mini-cart')).not.toBeVisible();
});

test('tampered cart and invalid/expired payment drafts are rejected',async({page})=>{
  await seed(page,{cart:[{id:'unknown',qty:1},{id:'bola-ikan',qty:3},{id:'rasa-ayam',qty:200},{id:'rasa-ayam',qty:1},{id:'risoles',qty:1,variant:'fake'}]});
  await page.goto('/cart.html');await expect(page.locator('.cart-item')).toHaveCount(1);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('dimsumBusipitCartV1'))[0].qty)).toBe(99);
  await page.evaluate(()=>localStorage.setItem('dimsumBusipitCartV1','{invalid'));await page.reload();await expect(page.locator('[data-cart-empty]')).toBeVisible();
  await seed(page,{order:true});await page.evaluate(()=>{let o=JSON.parse(sessionStorage.getItem('dimsumBusipitPendingOrderV1'));o.items[0].price=1;sessionStorage.setItem('dimsumBusipitPendingOrderV1',JSON.stringify(o));});
  await page.goto('/pembayaran.html');await expect(page.locator('[data-payment-empty]')).toBeVisible();
  await seed(page,{order:true});await page.evaluate(()=>{let o=JSON.parse(sessionStorage.getItem('dimsumBusipitPendingOrderV1'));o.createdAt-=25*3600000;sessionStorage.setItem('dimsumBusipitPendingOrderV1',JSON.stringify(o));});
  await page.goto('/pembayaran.html');await expect(page.locator('[data-payment-empty]')).toBeVisible();
});

test('accessibility on all five pages, populated cart and payment',async({page},info)=>{
  await seed(page,{order:true});
  for(const file of ['index','katalog','contact','cart','pembayaran']){
    await page.goto('/'+file+'.html');await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const result=await page.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));});
    await info.attach(file+'-axe.json',{body:JSON.stringify(result,null,2),contentType:'application/json'});
    expect(result,file+' accessibility').toEqual([]);
    const headings=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'rule',values:['heading-order']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
    expect(headings,file+' heading hierarchy').toEqual([]);
  }
});

test('homepage survives repeated breakpoint changes without ResizeObserver errors',async({page})=>{
  await page.goto('/index.html');
  for(let cycle=0;cycle<2;cycle++)for(const width of [320,576,768,1199,1200,991,992,390]){
    await page.setViewportSize({width,height:844});
    const columns=width>=1200?5:width>=768?4:width>=576?3:2;
    await expect(page.locator('[data-featured-products] .product-card')).toHaveCount(Math.ceil(9/columns)*columns);
    await layout(page);
  }
});

test('catalog reserves icon and product space while scripts load slowly',async({page})=>{
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  await page.route('**/js/icons.js',async route=>{await pending;await route.continue();});
  try {
    await page.goto('/katalog.html',{waitUntil:'commit'});
    await expect(page.locator('[data-product-grid]')).toHaveAttribute('aria-busy','true');
    await page.waitForFunction(()=>getComputedStyle(document.body).fontFamily.includes('Nunito'));
    // fonts.ready waits for DOMContentLoaded in Firefox/WebKit; scripts are intentionally held here.
    await page.evaluate(()=>document.fonts.load('400 16px Nunito'));
    const selectors=['.info-notice > span:last-child','.catalog-meta > a','.breadcrumbs > span:last-child'];
    const before=await page.evaluate(selectors=>selectors.map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {left:r.left,width:r.width};}),selectors);
    expect(await page.locator('.site-footer').evaluate(el=>el.getBoundingClientRect().top)).toBeGreaterThan(await page.evaluate(()=>innerHeight));
    release();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('.product-card')).toHaveCount(39);
    const after=await page.evaluate(selectors=>selectors.map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {left:r.left,width:r.width};}),selectors);
    for(let index=0;index<before.length;index++){
      expect(Math.abs(before[index].left-after[index].left),selectors[index]+' shifted horizontally').toBeLessThanOrEqual(1);
      expect(Math.abs(before[index].width-after[index].width),selectors[index]+' changed width').toBeLessThanOrEqual(1);
    }
  } finally {release();}
});
