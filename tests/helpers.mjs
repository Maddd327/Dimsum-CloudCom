import { test as base, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
export const CART = 'dimsumBusipitCartV1';
export const ORDER = 'dimsumBusipitPendingOrderV1';
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/https:\/\/(?:fonts\.(?:googleapis|gstatic)\.com|maps\.google\.com)\//, route => route.fulfill({status:200,contentType:route.request().resourceType()==='stylesheet'?'text/css':'text/html',body:''}));
    await page.addInitScript(() => { Math.random = () => 0.5; window.__waCalls = []; window.open = url => { window.__waCalls.push(url); return { opener: null }; }; });
    await use(page);
    expect(errors, 'uncaught browser errors').toEqual([]);
  }
});
export { expect };
export async function seed(page, { cart = [{id:'rasa-ayam',qty:2},{id:'udang-keju',qty:1}], order = false } = {}) {
  await page.goto('/index.html');
  await page.evaluate(({cart,order,CART,ORDER}) => {
    localStorage.setItem(CART, JSON.stringify(cart));
    if (order) sessionStorage.setItem(ORDER, JSON.stringify({createdAt:Date.now(),customerName:'Pelanggan QA',customerPhone:'08000000000',pickup:'delivery',address:'Alamat uji',note:'-',payment:'QRIS',items:cart.map(item=>({...item,price:window.DIMSUM_DATA.products.find(p=>p.id===item.id).price}))}));
  }, {cart,order,CART,ORDER});
}
export async function fillCustomer(page, phone = '08000000000') {
  await page.locator('#customer-name').fill('Pelanggan QA');
  await page.locator('#customer-phone').fill(phone);
  await page.locator('#customer-address').fill('Alamat uji');
}
export async function screenshot(page, name, project) {
  const dir=join('.data/audit', process.env.AUDIT_STAGE || 'after', 'screenshots', project);
  await mkdir(dir,{recursive:true});
  const fitsImageLimit=await page.evaluate(()=>document.documentElement.scrollHeight*devicePixelRatio<30000);
  await page.screenshot({path:join(dir,name+'.png'),fullPage: fitsImageLimit && !(await page.locator('dialog[open]').count())});
}
export async function layout(page) {
  await page.evaluate(() => document.fonts.ready);
  // Viewport updates can reach innerWidth before the browser applies its media queries.
  // Measure after the next paint, including ResizeObserver work queued by the resize.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const problems=await page.evaluate(() => {
    const errors=[];
    const width=document.documentElement.clientWidth;
    if(document.documentElement.scrollWidth>width+1)errors.push('document horizontal overflow');
    for(const el of document.querySelectorAll('.product-card,.contact-row,.menu-preview li,.payment-items li,.payment-total,.variant-dialog[open],.mini-cart__panel:not([hidden]),.form-field,.cart-item,.cart-item__content,.cart-item__heading,.quantity-control,.reseller-summary,.reseller-discount,.reseller-discount__heading,.v-ticket,.v-dialog[open],.v-dialog__head,.v-code-form,.v-field-pair,.v-admin-voucher,.v-admin-topbar,.v-admin-workspace,.v-login,.v-checkout-voucher,.v-real-countdown,.v-history-order')) {
      const r=el.getBoundingClientRect();
      if(!r.width||!r.height)continue;
      if(r.left < -1 || r.right > width+1 || el.scrollWidth>el.clientWidth+1)errors.push({class:el.className,width,left:r.left,right:r.right,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth});
    }
    for(const el of document.querySelectorAll('.product-card button,.quantity-control button,.icon-button,.nav-toggle,.payment-submit,.menu-add')) {
      const r=el.getBoundingClientRect();
      if(r.width&&r.height&&!el.disabled&&(r.width<43||r.height<43))errors.push(el.className+': touch target below 44px');
    }
    return errors;
  });
  expect(problems).toEqual([]);
}
