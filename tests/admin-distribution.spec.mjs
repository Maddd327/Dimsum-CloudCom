import {test,expect,layout,screenshot} from './helpers.mjs';
import {randomUUID} from 'node:crypto';
test.use({timezoneId:'Asia/Jakarta'});

async function login(page) {
  await page.goto('/admin-voucher.html');
  await page.locator('#admin-email').fill('qa@example.test');
  await page.locator('#admin-password').fill('isolated-test-password');
  await page.locator('[data-login-design] button').click();
  await expect(page.locator('[data-admin-shell]')).toBeVisible();
  await page.locator('.v-admin-sidebar [data-admin-nav="create"]').click();
}

async function publishFromForm(page,{type='pack',publicOffer=false,region='',minPacks=1}={}) {
  const code='DIST-'+randomUUID().slice(0,8).toUpperCase();
  await page.locator('#voucher-name').fill('Distribution QA '+code);
  await page.locator('#voucher-type').selectOption(type);
  if(type==='shipping-cap')await page.locator('#voucher-amount').fill('15000');
  if(type==='pack'){
    await page.locator('#voucher-amount').fill('3000');
    await page.locator('#voucher-scope').selectOption('siomay');
    await page.locator('#voucher-max-order').fill('4');
    await page.locator('#voucher-reseller').selectOption('exclude');
    await page.locator('#voucher-duration').fill('24');
  }
  if(region)await page.locator('#voucher-region').fill(region);
  await page.locator('#voucher-min-pack').fill(String(minPacks));
  await page.locator('#voucher-code-mode').selectOption('manual');
  await page.locator('#voucher-code').fill(code);
  await page.locator('#voucher-public').selectOption(String(publicOffer));
  await page.locator('[data-add-draft]').click();
  await expect(page.locator('[data-draft-list]')).toContainText(code);
  await page.locator('[data-generate-demo]').click();
  await expect(page.locator('[data-admin-voucher-list]')).toContainText(code);
  return code;
}

for(const type of ['shipping','shipping-cap'])test('admin form publishes public '+type+' and customer can claim it',async({page})=>{
  await login(page);
  const code=await publishFromForm(page,{type,publicOffer:true,region:'Surabaya, Lamongan',minPacks:10});
  await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);
  const offer=page.locator('.v-real-promos .v-ticket').filter({hasText:code});
  await expect(offer).toBeVisible();
  await offer.locator('[data-real-claim]').click();
  await expect(page.locator('#real-wallet')).toBeVisible();
  await expect(page.locator('[data-real-wallet-list]')).toContainText(code);
  await expect(page.locator('[data-real-wallet-list] [data-real-use]')).toBeEnabled();
});

async function campaignFromForm(page,code,{name='Kejutan Siomay Bu Sipit Minggu ini',caption='Khusus pesanan di bawah 5 pack. Potongan Rp3.000 / pack untuk maksimal 2 pack Siomay.'}={}){
  await page.locator('.v-admin-sidebar [data-admin-nav="random"]').click();
  await page.locator('#campaign-source').selectOption('existing');
  const option=page.locator('#campaign-voucher option').filter({hasText:code});
  await page.locator('#campaign-voucher').selectOption(await option.getAttribute('value'));
  await page.locator('#campaign-name').fill(name);
  await page.locator('#campaign-description').fill(caption);
  await page.locator('#campaign-probability').fill('100');
  await page.locator('#campaign-quota').fill('1');
  await page.locator('#campaign-period').selectOption('7');
  await page.locator('[data-random-design-form] button[type="submit"]').click();
  await expect(page.locator('.v-toast')).toHaveText('Kampanye hadiah tersimpan.');
  return {name,caption};
}

test('admin campaign creates a personal offer, preserves caption and starts the timer only on claim',async({page,browser},info)=>{
  await login(page);const code=await publishFromForm(page);
  const {name,caption}=await campaignFromForm(page,code);
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});await layout(page);}
  await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);
  await expect(page.locator('#real-detail')).toBeVisible();
  await expect(page.locator('#real-detail')).toContainText(name);
  await expect(page.locator('#real-detail')).toContainText(caption);
  await expect(page.locator('#real-detail')).toContainText('Masa aktif baru dimulai');
  const first=await page.evaluate(()=>window.BusipitVouchers.api('wallet'));
  expect(first.claims).toHaveLength(0);expect(first.gifts.filter(g=>g.voucher.code===code)).toHaveLength(1);
  const ownOffer=page.locator('[data-real-gift-offer]').filter({hasText:code});
  for(const width of [320,360,375,390,393,412,430,600,768,820,1024,1280,1366,1440,1920]){
    await page.setViewportSize({width,height:844});await layout(page);
    if(width===390)await screenshot(page,'pending-gift-popup-390',info.project.name);
  }
  await page.locator('#real-detail [data-real-close]').click();await expect(ownOffer).toBeVisible();
  await expect(ownOffer).toContainText(name);await expect(ownOffer).toContainText(caption);
  await page.reload();await page.evaluate(()=>window.BusipitVouchers.ready);
  const after=await page.evaluate(()=>window.BusipitVouchers.api('wallet'));
  expect(after.gifts[0].id).toBe(first.gifts[0].id);expect(after.gifts[0].expiresAt).toBe(first.gifts[0].expiresAt);expect(after.claims).toHaveLength(0);
  const other=await browser.newContext();try{
    const guest=await other.newPage();await guest.goto('/index.html');await guest.evaluate(()=>window.BusipitVouchers.ready);
    await expect(guest.locator('[data-real-gift-offer]').filter({hasText:code})).toHaveCount(0);
    expect((await guest.evaluate(()=>window.BusipitVouchers.api('wallet'))).gifts.some(g=>g.voucher.code===code)).toBe(false);
  }finally{await other.close();}
  await ownOffer.locator('[data-real-claim]').click();await expect(page.locator('#real-wallet')).toBeVisible();
  const claimed=await page.evaluate(()=>window.BusipitVouchers.api('wallet'));
  expect(claimed.gifts).toHaveLength(0);const voucher=claimed.claims.find(c=>c.voucher.code===code);expect(voucher.expiresAt-voucher.claimedAt).toBe(86400000);
  await expect(ownOffer).toHaveCount(0);await page.locator('#real-wallet [data-real-close]').click();
  await page.evaluate(()=>localStorage.setItem('dimsumBusipitCartV1',JSON.stringify([{id:'rasa-ayam',qty:2}])));
  await page.goto('/cart.html');await page.evaluate(()=>window.BusipitVouchers.ready);await page.locator('.v-checkout-voucher').click();
  await page.locator(`[data-real-use="${voucher.issuanceId}"]`).click();await expect(page.locator('[data-cart-total]')).toContainText('68.000');
});

test('campaign caption is text and an unclaimed popup becomes unavailable at its deadline',async({page})=>{
  await login(page);const code=await publishFromForm(page);
  const malicious='<img src=x onerror="window.captionExecuted=true">';
  await campaignFromForm(page,code,{caption:malicious});await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);
  await expect(page.locator('#real-detail')).toContainText(malicious);await expect(page.locator('#real-detail img')).toHaveCount(0);
  expect(await page.evaluate(()=>window.captionExecuted)).toBeUndefined();
  const offer=(await page.evaluate(()=>window.BusipitVouchers.api('wallet'))).gifts.find(g=>g.voucher.code===code);
  const requests=[];page.on('request',r=>{if(r.url().includes('/api/vouchers'))requests.push(r.url());});
  await page.clock.install();await page.clock.fastForward(offer.expiresAt-Date.now()+10000);
  await expect(page.locator('#real-detail [data-real-claim]')).toBeDisabled();
  await expect(page.locator('#real-detail [data-real-claim]')).toHaveText('Waktu klaim habis');
  await expect(page.locator('[data-real-gift-offer]').filter({hasText:code})).toHaveCount(0);expect(requests).toEqual([]);
});

test('campaign default dates use the admin local day near midnight in WIB',async({page})=>{
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
  const midnight=new Date(today+'T00:30:00+07:00');await page.clock.install({time:midnight});await login(page);
  await page.locator('.v-admin-sidebar [data-admin-nav="random"]').click();
  await expect(page.locator('#campaign-start')).toHaveValue(today);
  const expectedEnd=new Date(new Date(today+'T00:00:00Z').getTime()+7*86400000).toISOString().slice(0,10);
  await expect(page.locator('#campaign-end')).toHaveValue(expectedEnd);
});

test('Hadiah acak creates a fully custom voucher directly and the winner claims it later',async({page},info)=>{
 await login(page);await page.locator('.v-admin-sidebar [data-admin-nav="random"]').click();
 await expect(page.locator('#campaign-source')).toHaveValue('new');await expect(page.locator('#campaign-voucher')).toBeHidden();
 const code='DIRECT-'+randomUUID().slice(0,8).toUpperCase(),name='Kejutan Ayam 50% '+code,caption='Di bawah 5 pack, diskon satu pack Ayam. Klaim dahulu, berlaku 24 jam.';
 await page.locator('#campaign-name').fill(name);await page.locator('#campaign-description').fill(caption);
 await page.locator('#random-voucher-name').fill('Voucher Ayam khusus penerima');
 await page.locator('#random-voucher-type').selectOption('percent');await page.locator('#random-voucher-amount').fill('50');
 await page.locator('#random-voucher-max-discount').fill('20000');await page.locator('#random-voucher-max-order').fill('4');await page.locator('#random-voucher-max-pack').fill('1');
 await page.locator('#random-voucher-reseller').selectOption('exclude');await page.locator('#random-voucher-duration').fill('24');
 await page.locator('#random-voucher-code-mode').selectOption('manual');await page.locator('#random-voucher-code').fill(code);
 await page.locator('#random-voucher-quota').fill('1');await page.locator('#campaign-quota').fill('1');await page.locator('#campaign-probability').fill('100');
 await expect(page.locator('[data-random-preview]')).toContainText(name);await expect(page.locator('[data-random-preview]')).toContainText(caption);await expect(page.locator('[data-random-preview]')).toContainText('50%');
 await expect(page.locator('[data-random-simulation]')).toContainText('18.500');
 await page.locator('[data-field-help="random-voucher-max-order-help"]').click();await expect(page.locator('#random-voucher-max-order-help')).toBeVisible();
 await page.keyboard.press('Escape');
 expect(await page.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(el=>el.id);return ids.length===new Set(ids).size;})).toBe(true);
 for(const width of [320,360,390,430,768,820,1024,1440,1920]){await page.setViewportSize({width,height:844});await layout(page);}
 await page.setViewportSize({width:1440,height:1000});await screenshot(page,'random-voucher-builder',info.project.name);
 await page.locator('[data-random-design-form] button[type="submit"]').click();await expect(page.locator('.v-toast')).toHaveText('1 kode dan kampanye hadiah berhasil diterbitkan.');
 await expect(page.locator('[data-saved-campaigns]')).toContainText(code);
 const admin=await page.evaluate(()=>window.BusipitVouchers.api('admin')),v=admin.issuances.find(v=>v.code===code);
 expect(v).toMatchObject({type:'percent',amount:50,maxPacks:1,maxOrderPacks:4,durationMs:86400000,public:false,reseller:'exclude',products:['rasa-ayam']});
 // Clicking again without changing the form reuses the successful request.
 await page.locator('[data-random-design-form] button[type="submit"]').click();await expect(page.locator('.v-toast')).toHaveText('1 kode dan kampanye hadiah berhasil diterbitkan.');
 expect((await page.evaluate(()=>window.BusipitVouchers.api('admin'))).campaigns.filter(c=>c.name===name)).toHaveLength(1);
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);await expect(page.locator('#real-detail')).toContainText(caption);
 const wallet=await page.evaluate(()=>window.BusipitVouchers.api('wallet'));expect(wallet.claims).toHaveLength(0);expect(wallet.gifts.find(g=>g.voucher.code===code)).toBeTruthy();
 await page.locator('#real-detail [data-real-claim]').click();await expect(page.locator('#real-wallet')).toBeVisible();
 const claimed=(await page.evaluate(()=>window.BusipitVouchers.api('wallet'))).claims.find(c=>c.voucher.code===code);
 expect(claimed.expiresAt-claimed.claimedAt).toBe(86400000);
 const quote=await page.evaluate(id=>window.BusipitVouchers.api('quote',{items:[{id:'rasa-ayam',qty:2}],vouchers:[id]}),v.id);
 expect(quote.pricing.voucherDiscount).toBe(18500);expect(quote.pricing.total).toBe(55500);
});

test('random builder switches benefit types and generates multiple codes with its own settings',async({page})=>{
 await login(page);await page.locator('.v-admin-sidebar [data-admin-nav="random"]').click();
 for(const type of ['shipping','shipping-cap','subtotal','pack']){
  await page.locator('#random-voucher-type').selectOption(type);
  if(type.startsWith('shipping')){await expect(page.locator('#random-voucher-region')).toBeVisible();await page.locator('#random-voucher-region').fill('Surabaya');}
  else await expect(page.locator('#random-voucher-region')).toBeHidden();
 }
 await page.locator('#random-voucher-amount').fill('3000');await page.locator('#random-voucher-code-count').fill('3');await page.locator('#random-voucher-quota').fill('2');
 await page.locator('#random-voucher-duration').fill('2');await page.locator('#random-voucher-duration-unit').selectOption('hari');await page.locator('#random-voucher-scope').selectOption('siomay');
 const name='Multi code '+randomUUID().slice(0,8);await page.locator('#campaign-name').fill(name);await page.locator('#campaign-min-orders').fill('1000');
 await page.locator('[data-random-design-form] button[type="submit"]').click();await expect(page.locator('.v-toast')).toHaveText('3 kode dan kampanye hadiah berhasil diterbitkan.');
 const admin=await page.evaluate(()=>window.BusipitVouchers.api('admin')),c=admin.campaigns.find(c=>c.name===name),v=admin.issuances.filter(v=>c.pool.includes(v.id));
 expect(v).toHaveLength(3);expect(new Set(v.map(v=>v.code)).size).toBe(3);expect(v.every(v=>v.type==='pack'&&v.amount===3000&&v.quota===2&&v.durationMs===172800000&&v.scope==='siomay')).toBe(true);
 // Other voucher editor keeps its original defaults and selection.
 await page.locator('.v-admin-sidebar [data-admin-nav="create"]').click();await expect(page.locator('#voucher-amount')).toHaveValue('4000');await expect(page.locator('#voucher-scope')).toHaveValue('selected');
});
