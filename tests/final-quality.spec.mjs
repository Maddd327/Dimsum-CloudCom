import {test,expect,seed,fillCustomer,layout,screenshot} from './helpers.mjs';
import {randomUUID} from 'node:crypto';

async function issue(page,overrides={}) {
  await page.evaluate(()=>window.BusipitVouchers.ready);
  return page.evaluate(async overrides=>{
    const api=window.BusipitVouchers.api,now=Date.now();
    await api('login',{email:'qa@example.test',password:'isolated-test-password'});
    const {draft}=await api('draft',{voucher:{name:'Final QA',type:'pack',scope:'selected',products:['rasa-ayam'],amount:4000,minPacks:1,maxPacks:2,minSpend:0,quota:5,durationMs:7200000,start:now-1000,end:now+86400000,codeMode:'manual',codeCount:1,code:'FINAL-'+crypto.getRandomValues(new Uint32Array(1))[0].toString(16).toUpperCase(),...overrides}});
    const voucher=(await api('generate',{ids:[draft.id],key:window.BusipitVouchers.requestKey()})).issuances[0];
    await api('claim',{id:voucher.id});return voucher;
  },overrides);
}
async function wallet(page) {
  await page.getByRole('button',{name:/^(Voucher Saya|Pilih voucher)\b/}).first().click();
  await expect(page.locator('#real-wallet')).toBeVisible();
  await expect(page.locator('[data-real-wallet-list]')).toHaveAttribute('aria-busy','false');
}

test('invalid shared voucher storage recovers and leaves checkout usable',async({page,context})=>{
  await seed(page,{cart:[{id:'rasa-ayam',qty:2}]});
  const voucher=await issue(page);
  await page.goto('/cart.html');await page.evaluate(()=>window.BusipitVouchers.ready);
  const other=await context.newPage();await other.goto('/contact.html');
  for(const value of ['null','{}','"unexpected"','[null,4,"'+voucher.id+'","'+voucher.id+'"]']) {
    await other.evaluate(value=>localStorage.setItem('busipitVoucherSelection',value),value);
    await expect.poll(()=>page.evaluate(()=>{
      try {const value=JSON.parse(localStorage.getItem('busipitVoucherSelection'));return Array.isArray(value)&&value.length<=3&&value.every(id=>typeof id==='string')&&new Set(value).size===value.length;}catch{return false;}
    })).toBe(true);
  }
  await other.close();await wallet(page);
  const use=page.locator(`[data-real-use="${voucher.id}"]`);
  await expect(use).toBeEnabled();if(await use.textContent()==='Lepas')await use.click();await use.click();
  await expect(page.locator('[data-cart-total]')).toContainText('66.000');
  await page.locator('#real-wallet [data-real-close]').click();await fillCustomer(page);
  await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);
  await expect(page.locator('[data-payment-content]')).toBeVisible();
});

test('an active voucher stops offering Pakai when its displayed timer expires without polling',async({page})=>{
  await page.goto('/index.html');const voucher=await issue(page,{durationMs:60000});
  await wallet(page);await expect(page.locator(`[data-real-use="${voucher.id}"]`)).toBeEnabled();
  const requests=[];page.on('request',r=>{if(r.url().includes('/api/vouchers'))requests.push(r.url());});
  await page.clock.install();await page.clock.fastForward(61000);
  await expect(page.locator(`[data-real-use="${voucher.id}"]`)).toHaveCount(0);
  await expect(page.locator('[data-real-active]')).toHaveText('0 aktif');
  expect(requests).toEqual([]);
});

test('mobile wallet long codes, details and keyboard-height dialogs remain reachable',async({page},info)=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/index.html');
  const name='Voucher Ayam '+ 'istimewa '.repeat(9),code='QA'+randomUUID().replaceAll('-','').slice(0,28).toUpperCase();
  const voucher=await issue(page,{name,description:'Syarat voucher lengkap '.repeat(12),code});
  await wallet(page);
  for(const size of [{width:320,height:740},{width:393,height:844},{width:390,height:300},{width:844,height:390}]) {
    await page.setViewportSize(size);await layout(page);
    const d=await page.locator('#real-wallet').boundingBox();expect(d.y).toBeGreaterThanOrEqual(0);expect(d.y+d.height).toBeLessThanOrEqual(size.height+1);
    await page.locator('#real-wallet [data-real-close]').click();await wallet(page);
  }
  await page.setViewportSize({width:390,height:844});await screenshot(page,'final-long-code-wallet-390',info.project.name);
  await page.locator('#real-wallet [data-real-detail]').first().click();
  await expect(page.locator('#real-detail')).toContainText(voucher.code);await expect(page.locator('#real-detail')).toContainText(name);
  await page.setViewportSize({width:390,height:300});await layout(page);
  await page.locator('#real-detail [data-real-close]').click();await expect(page.locator('#real-detail')).not.toBeVisible();
});

test('browser back and forward recover voucher requests and cart without uncaught errors',async({page})=>{
  await seed(page,{cart:[{id:'rasa-ayam',qty:1}]});await page.goto('/cart.html');await fillCustomer(page);
  await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);
  await expect(page.locator('[data-payment-content]')).toBeVisible();
  await page.goBack();await expect(page).toHaveURL(/cart.html/);await wallet(page);
  await page.locator('#real-wallet [data-real-close]').click();await page.goForward();
  await expect(page.locator('[data-payment-content]')).toBeVisible();await layout(page);
  await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);
});

test('QRIS timer prevents confirmation after its five-minute window',async({page})=>{
  await seed(page);await page.goto('/cart.html');await fillCustomer(page);
  await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);
  await expect(page.locator('[data-payment-content]')).toBeVisible();
  await page.clock.install();await page.clock.fastForward(301000);
  await expect(page.locator('.v-real-countdown')).toContainText('Waktu pembayaran habis');
  await expect(page.locator('[data-checkout-button]')).toBeDisabled();
  expect(await page.evaluate(()=>window.__waCalls.length)).toBe(0);
});

test('a failed product photo gets the existing placeholder and keeps its card usable',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.route('**/assets/optimized/products/rasa-ayam-*.webp',route=>route.abort('failed'));
  await page.goto('/katalog.html');
  const photo=page.locator('[data-add-product="rasa-ayam"]').locator('..').locator('..').locator('img');
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toHaveAttribute('src','assets/optimized/produk-placeholder.svg');
  await expect.poll(()=>photo.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  await layout(page);await page.locator('[data-add-product="rasa-ayam"]').click();
  await expect(page.locator('[data-mini-badge]')).toHaveText('1');
});

test('real admin panels and help fit every required viewport and landscape',async({page},info)=>{
  await page.goto('/index.html');await issue(page,{name:'Promo'+'A'.repeat(95),code:'QA'+randomUUID().replaceAll('-','').slice(0,28).toUpperCase()});
  await page.evaluate(async()=>{
    const api=window.BusipitVouchers.api;
    const {order}=await api('createOrder',{key:window.BusipitVouchers.requestKey(),method:'COD',items:[{id:'rasa-ayam',qty:1}],vouchers:[],customer:{customerName:'QA',customerPhone:'08000000000',pickup:'pickup',note:'-'}});
    await api('confirm',{id:order.id});
  });
  await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();
  const widths=[320,360,375,390,393,412,430,600,768,820,1024,1280,1366,1440,1920];
  for(const width of widths) {
    await page.setViewportSize({width,height:844});
    for(const panel of ['overview','create','vouchers','random','history']) {
      const button=page.locator(`[data-admin-nav="${panel}"]`).first();
      await button.click();await layout(page);
    }
  }
  await page.locator('[data-admin-nav="create"]').first().click();
  for(const size of [{width:320,height:740},{width:390,height:300},{width:844,height:390},{width:820,height:1180}]) {
    await page.setViewportSize(size);await page.getByRole('button',{name:'Penjelasan Maks. pack pesanan',exact:true}).click();
    await expect(page.locator('#voucher-max-order-help')).toBeVisible();await layout(page);
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({width:393,height:844});await screenshot(page,'final-admin-form-393',info.project.name);
});
