import {test,expect,seed,fillCustomer,layout} from './helpers.mjs';
test.use({hasTouch:true,viewport:{width:390,height:844}});

test('touch navigation and QRIS checkout remain usable on a phone',async({page})=>{
  await page.goto('/index.html');
  await page.locator('[data-nav-toggle]').tap();await page.locator('.nav-link[href="katalog.html"]').tap();
  await expect(page).toHaveURL(/katalog.html/);
  await page.locator('[data-add-product="rasa-ayam"]').tap();await page.locator('.mini-cart__footer a').tap();
  await fillCustomer(page,'+62 812-1234-5678');
  await page.locator('[data-checkout-button]').tap();await expect(page).toHaveURL(/pembayaran.html/);await layout(page);
  await page.locator('[data-checkout-button]').tap();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);
});

test('actual offline upload failure restores controls and preserves the order',async({page,context})=>{
  await seed(page,{order:true});await page.goto('/pembayaran.html');await expect(page.locator('[data-payment-content]')).toBeVisible();
  await page.locator('#payment-proof').setInputFiles({name:'offline.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS2kAAAAASUVORK5CYII=','base64')});
  await expect(page.locator('[data-payment-proof-status]')).toContainText('siap');
  await context.setOffline(true);page.once('dialog',d=>d.accept());await page.locator('[data-checkout-button]').tap();
  await expect(page.locator('[data-payment-proof-status]')).toContainText('Koneksi terputus');
  await expect(page.locator('[data-checkout-button]')).toBeEnabled();await expect(page.locator('#payment-proof')).toBeEnabled();
  expect(await page.evaluate(()=>window.__waCalls.length)).toBe(0);
  // A disconnected browser cannot atomically confirm an order. Reconnect and retry the same order.
  await context.setOffline(false);await page.locator('[data-checkout-button]').tap();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);
  const text=await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'));expect(text).toContain('113.000');
  await page.reload();await expect(page.locator('[data-payment-content]')).toBeVisible();
});
