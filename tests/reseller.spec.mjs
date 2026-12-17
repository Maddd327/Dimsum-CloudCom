import { test, expect, seed, fillCustomer, layout, screenshot, ORDER } from './helpers.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const mixed = [{ id: 'rasa-ayam', qty: 3 }, { id: 'udang-keju', qty: 2 }];
const money = value => value.replace(/\s/g, '');
const row = (page, id) => page.locator('.cart-item').filter({ has: page.locator(`[data-remove-product="${id}"]`) });

test('reseller switches at five total packs and synchronizes mixed carts between tabs', async ({ page, context }) => {
  await seed(page, { cart: [{ id: 'rasa-ayam', qty: 4 }] });
  await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('148.000');
  await expect(page.locator('[data-cart-reseller-summary]')).toBeHidden();
  await row(page, 'rasa-ayam').locator('[data-quantity-action="increase"]').click();
  await expect(page.locator('[data-cart-total]')).toContainText('170.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('15.000');
  await expect(row(page, 'rasa-ayam').locator('.cart-item__heading p')).toContainText('37.000');
  await expect(row(page, 'rasa-ayam').locator('.cart-item__footer > strong')).toContainText('185.000');
  await expect(page.locator('.reseller-discount__calculation')).toContainText('5 pack × Rp');
  await expect(page.locator('.reseller-discount__calculation')).toContainText('3.000');
  await row(page, 'rasa-ayam').locator('[data-quantity-action="increase"]').click();
  await expect(page.locator('[data-cart-total]')).toContainText('204.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('18.000');
  await row(page, 'rasa-ayam').locator('[data-quantity-action="decrease"]').click();
  await row(page, 'rasa-ayam').locator('[data-quantity-action="decrease"]').click();
  await expect(page.locator('[data-cart-total]')).toContainText('148.000');
  await expect(page.locator('[data-cart-reseller-summary]')).toBeHidden();

  const other = await context.newPage();
  try {
    await other.goto('/katalog.html');
    await other.locator('[data-add-product="udang-keju"]').click();
    await expect(page.locator('[data-cart-total]')).toContainText('173.000');
    await expect(other.locator('[data-mini-total]').first()).toContainText('173.000');
    await expect(other.locator('[data-mini-reseller]')).toContainText('14.000');
    await expect(other.locator('.mini-cart-item').filter({ has: other.locator('[data-remove-product="udang-keju"]') }).locator('.mini-cart-item__actions > strong')).toContainText('39.000');
    await expect(row(page, 'rasa-ayam').locator('.cart-item__footer > strong')).toContainText('148.000');
    await other.locator('[data-remove-product="udang-keju"]').click();
    await expect(page.locator('[data-cart-total]')).toContainText('148.000');
    await expect(other.locator('[data-mini-reseller]')).toBeHidden();
  } finally { await other.close(); }
});

test('reseller uses the correct discount for each price class, counts packs instead of contents, and fits small screens', async ({ page }, info) => {
  const cart = [
    { id: 'rasa-ayam', qty: 1 }, { id: 'udang-keju', qty: 1 },
    { id: 'mix', qty: 1 }, { id: 'sosis-solo', qty: 1 },
    { id: 'risoles', qty: 1, variant: 'Ragout Creamy' }, { id: 'keju-lumer', qty: 1 },
    { id: 'keichak', qty: 1 }, { id: 'pangsit-udang', qty: 1 }
  ];
  await seed(page, { cart }); await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('255.000');
  await expect(page.locator('[data-cart-reseller-summary]')).toContainText('276.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('21.000');
  await expect(page.locator('.reseller-discount__calculation > p')).toHaveCount(2);
  await expect(page.locator('.reseller-discount__calculation > p').nth(0)).toContainText('5 pack × Rp');
  await expect(page.locator('.reseller-discount__calculation > p').nth(0)).toContainText('15.000');
  await expect(page.locator('.reseller-discount__calculation > p').nth(1)).toContainText('3 pack × Rp');
  await expect(page.locator('.reseller-discount__calculation > p').nth(1)).toContainText('6.000');
  for (const [id, price] of [['rasa-ayam','37.000'],['udang-keju','39.000'],['mix','36.000'],['sosis-solo','15.000'],['risoles:Ragout%20Creamy','25.000'],['keju-lumer','50.000'],['keichak','45.000'],['pangsit-udang','29.000']]) {
    await expect(row(page, id).locator('.cart-item__heading p')).toContainText(price);
    await expect(row(page, id).locator('.cart-item__footer > strong')).toContainText(price);
  }
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({ width, height: 844 }); await layout(page);
    expect(await page.locator('[data-cart-reseller-summary]').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (info.project.name === 'chromium') await screenshot(page, 'reseller-cart-' + width, info.project.name);
  }
  await fillCustomer(page); await page.locator('[data-checkout-button]').click();
  await expect(page).toHaveURL(/pembayaran.html/);
  expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).items.map(item => item.price), ORDER))
    .toEqual([34000,37000,33000,12000,22000,47000,43000,27000]);
  for (const element of await page.locator('[data-payment-total]').all()) await expect(element).toContainText('255.000');
  await seed(page, { cart: [{ id: 'risoles', qty: 1, variant: 'Ragout Creamy' }] }); await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('25.000');
  await expect(page.locator('[data-cart-reseller-summary]')).toBeHidden();
  await seed(page, { cart: [{ id: 'risoles', qty: 2, variant: 'Ragout Creamy' }, { id: 'risoles', qty: 3, variant: 'Ayam Spicy Lava' }] }); await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('110.000');
  await expect(page.locator('[data-cart-item-count]')).toHaveText('5 pack');
  await expect(page.locator('.cart-item__heading p')).toHaveCount(2);
  for (const element of await page.locator('.cart-item__heading p').all()) await expect(element).toContainText('25.000');
});

test('reseller QRIS snapshot survives refresh and cart changes; proof and COD use the same net prices', async ({ page }, info) => {
  await seed(page, { cart: mixed }); await page.goto('/cart.html'); await fillCustomer(page);
  await page.locator('[data-checkout-button]').click(); await expect(page).toHaveURL(/pembayaran.html/);
  const snapshot = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), ORDER);
  expect(snapshot.items.map(item => [item.basePrice, item.price])).toEqual([[37000,34000],[39000,37000]]);
  await expect(page.locator('[data-payment-reseller-summary]')).toContainText('189.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('13.000');
  await expect(page.locator('[data-payment-items] li').nth(0)).toContainText('37.000');
  await expect(page.locator('[data-payment-items] li').nth(0).locator(':scope > strong')).toContainText('111.000');
  await expect(page.locator('[data-payment-items] li').nth(1)).toContainText('39.000');
  await expect(page.locator('[data-payment-items] li').nth(1).locator(':scope > strong')).toContainText('78.000');
  for (const element of await page.locator('[data-payment-total]').all()) await expect(element).toContainText('176.000');
  await page.evaluate(() => localStorage.setItem('dimsumBusipitCartV1', JSON.stringify([{ id:'rasa-ayam', qty:1 }])));
  await page.reload(); await expect(page.locator('[data-payment-content]')).toBeVisible();
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({ width, height:844 }); await layout(page);
    expect(await page.locator('[data-payment-reseller-summary]').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (info.project.name === 'chromium') await screenshot(page, 'reseller-payment-' + width, info.project.name);
  }
  await page.locator('#payment-proof').setInputFiles({name:'reseller-qa.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS2kAAAAASUVORK5CYII=','base64')});
  await expect(page.locator('[data-payment-proof-status]')).toContainText('siap');
  await page.locator('[data-checkout-button]').click(); await expect(page.locator('[data-payment-proof-status]')).toContainText('berhasil');
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBeGreaterThan(0);
  const qris = await page.evaluate(() => window.__waCalls[0]);
  expect(new URL(qris).pathname).toBe('/6289672973782');
  const text = money(new URL(qris).searchParams.get('text'));
  expect(text).toContain('3pack×Rp37.000=Rp111.000'); expect(text).toContain('2pack×Rp39.000=Rp78.000');
  expect(text).toContain('Subtotalharganormal:Rp189.000'); expect(text).toContain('Diskonreseller(5pack):-Rp13.000');
  expect(text).toContain('3pack×Rp3.000=-Rp9.000'); expect(text).toContain('2pack×Rp2.000=-Rp4.000');
  expect(text).toContain('TotalProduk:Rp176.000'); expect(text).toContain('Nominalpembayaranproduk:Rp176.000'); expect(text).toContain('/proof/');
  await seed(page, { cart: mixed }); await page.goto('/cart.html'); await fillCustomer(page); await page.locator('#payment').selectOption('COD');
  await page.locator('[data-checkout-button]').click();
  await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBeGreaterThan(0);
  const cod = await page.evaluate(() => window.__waCalls[0]); expect(new URL(cod).pathname).toBe('/6289672973782');
  expect(money(new URL(cod).searchParams.get('text'))).toContain('Diskonreseller(5pack):-Rp13.000');
  expect(money(new URL(cod).searchParams.get('text'))).toContain('TotalProduk:Rp176.000');
});

test('reseller normal-price receipt, discount card and square photos fit all device widths and landscape', async ({page}, info) => {
  const cart = [{id:'siomay-sosis',qty:1},{id:'tahu-bom',qty:1},{id:'rasa-crab',qty:3}];
  await seed(page, {cart}); await page.goto('/cart.html');
  await expect(page.locator('.cart-item')).toHaveCount(3);
  await expect(page.locator('[data-cart-total]')).toContainText('171.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('14.000');
  const sizes = [320,360,375,390,393,412,430,600,768,820,1024,1280,1366,1440,1920,359,575,576,767,991,992,1199,1200]
    .map(width => ({width,height:width < 600 ? 844 : 1000}));
  sizes.push({width:844,height:390},{width:740,height:320},{width:390,height:300});
  for (const size of sizes) {
    await page.setViewportSize(size); await layout(page);
    for (const photo of await page.locator('.cart-item > img').all()) {
      await photo.scrollIntoViewIfNeeded();
      await photo.evaluate(el => el.decode());
      const box = await photo.boundingBox();
      expect(Math.abs(box.width-box.height)).toBeLessThanOrEqual(1);
      expect(await photo.evaluate(el => getComputedStyle(el).objectFit)).toBe('cover');
    }
    if (info.project.name === 'chromium' && [320,390,820,1440].includes(size.width) && size.height > 300) {
      await screenshot(page, 'reseller-photo-receipt-' + size.width, info.project.name);
      await page.locator('.cart-summary').screenshot({path:`.data/audit/after/screenshots/chromium/reseller-discount-detail-${size.width}.png`});
      await page.locator('[data-cart-list]').screenshot({path:`.data/audit/after/screenshots/chromium/reseller-photo-detail-${size.width}.png`});
    }
  }
  await fillCustomer(page); await page.locator('[data-checkout-button]').click();
  await expect(page).toHaveURL(/pembayaran.html/);
  for (const size of sizes) { await page.setViewportSize(size); await layout(page); }
  await page.goto('/index.html'); await page.locator('[data-mini-toggle]').click();
  for (const size of sizes) { await page.setViewportSize(size); await layout(page); }
});

test('reseller discount details and normal prices are accessible in cart, QRIS and popup', async ({page}, info) => {
  await page.setViewportSize({width:320,height:844});
  await seed(page,{cart:mixed}); await page.goto('/cart.html');
  await fillCustomer(page); await page.locator('[data-checkout-button]').click();
  await expect(page).toHaveURL(/pembayaran.html/);
  for (const file of ['pembayaran','cart','index']) {
    await page.goto('/'+file+'.html');
    if(file==='index')await page.locator('[data-mini-toggle]').click();
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
    await info.attach('reseller-'+file+'-axe.json',{body:JSON.stringify(violations,null,2),contentType:'application/json'});
    expect(violations).toEqual([]);
  }
});

test('unavailable and invalid rows cannot unlock reseller; altered snapshot prices and quantities are rejected', async ({ page }) => {
  await seed(page, { cart: [{id:'rasa-ayam',qty:4},{id:'bola-ikan',qty:99},{id:'unknown',qty:99},{id:'risoles',qty:99,variant:'invalid'}] });
  await page.goto('/cart.html'); await expect(page.locator('[data-cart-total]')).toContainText('148.000');
  await expect(page.locator('[data-cart-reseller-summary]')).toBeHidden();
  await seed(page, { cart:mixed }); await page.goto('/cart.html'); await fillCustomer(page); await page.locator('[data-checkout-button]').click();
  await expect(page).toHaveURL(/pembayaran.html/);
  const snapshot = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), ORDER);
  for (const mutation of ['price','quantity','basePrice','outdatedRule','incorrectExceptionRate']) {
    await page.evaluate(({key,snapshot,mutation}) => {
      const changed=structuredClone(snapshot);
      if(mutation==='price')changed.items[0].price=1;
      else if(mutation==='quantity')changed.items[1].qty=1;
      else if(mutation==='basePrice')changed.items[0].basePrice=39000;
      else if(mutation==='outdatedRule')changed.items[0].price=35000;
      else changed.items[1].price=36000;
      sessionStorage.setItem(key,JSON.stringify(changed));
    }, { key:ORDER, snapshot, mutation });
    await page.reload(); await expect(page.locator('[data-payment-empty]')).toBeVisible();
  }
});

test('reseller respects exactly seven exceptions and every available product and Risoles flavor', async ({page}) => {
  const exceptions=['udang-keju','bola-keju','keichak','tahu-bom','lumpia-samosa','pangsit-tengiri','pangsit-udang'];
  await seed(page,{cart:exceptions.map(id=>({id,qty:1})).concat({id:'rasa-ayam',qty:1})});
  expect(await page.evaluate(()=>Object.keys(DIMSUM_DATA.reseller.discountOverrides))).toEqual(exceptions);
  await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('273.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('17.000');
  await page.getByText('Lihat ketentuan reseller',{exact:true}).click();
  await expect(page.locator('.reseller-rules')).toHaveAttribute('open','');
  for(const name of ['Udang Keju','Bola Keju','Keichak','Tahu Bom','Lumpia Samosa','Pangsit Tenggiri','Pangsit Udang'])await expect(page.locator('[data-reseller-exceptions]')).toContainText(name);
  await layout(page);
  await fillCustomer(page);await page.locator('[data-checkout-button]').click();
  await expect(page).toHaveURL(/pembayaran.html/);
  expect(await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)).items.map(item=>item.price),ORDER))
    .toEqual([37000,35000,43000,35000,35000,27000,27000,34000]);

  await seed(page,{cart:[{id:'udang-keju',qty:4}]});await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('156.000');
  await expect(page.locator('[data-cart-reseller-summary]')).toBeHidden();
  await row(page,'udang-keju').locator('[data-quantity-action="increase"]').click();
  await expect(page.locator('[data-cart-total]')).toContainText('185.000');
  await expect(page.locator('.reseller-discount__calculation > p')).toHaveCount(1);
  await expect(page.locator('.reseller-discount__calculation')).toContainText('5 pack × Rp');
  await expect(page.locator('.reseller-discount__calculation')).toContainText('2.000');

  const cart=await page.evaluate(()=>DIMSUM_DATA.products.filter(p=>p.available!==false&&p.price>0)
    .flatMap(p=>p.variants?p.variants.map(variant=>({id:p.id,qty:1,variant})):[{id:p.id,qty:1}]));
  expect(cart).toHaveLength(43);
  await seed(page,{cart});await page.goto('/cart.html');
  await expect(page.locator('[data-cart-total]')).toContainText('1.381.000');
  await expect(page.locator('.reseller-summary__subtotal')).toContainText('1.503.000');
  await expect(page.locator('.reseller-discount__amount')).toContainText('122.000');
  await expect(page.locator('.reseller-discount__calculation > p').nth(0)).toContainText('36 pack');
  await expect(page.locator('.reseller-discount__calculation > p').nth(1)).toContainText('7 pack');
  await fillCustomer(page);await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);
  const items=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)).items,ORDER);
  for(const item of items)expect(item.basePrice-item.price,item.id+(item.variant||'')).toBe(exceptions.includes(item.id)?2000:3000);
  for(const el of await page.locator('[data-payment-total]').all())await expect(el).toContainText('1.381.000');
  await page.reload();await expect(page.locator('[data-payment-content]')).toBeVisible();
});
