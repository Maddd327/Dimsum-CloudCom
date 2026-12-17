import {test,expect} from './helpers.mjs';
import {randomUUID} from 'node:crypto';

test('random builder retries a lost response with the same payload and publishes one campaign',async({page})=>{
 await page.goto('/admin-voucher.html');
 await page.locator('#admin-email').fill('qa@example.test');await page.locator('#admin-password').fill('isolated-test-password');await page.locator('[data-login-design] button').click();
 await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('.v-admin-sidebar [data-admin-nav="random"]').click();
 const name='Lost reply '+randomUUID().slice(0,8);await page.locator('#campaign-name').fill(name);await page.locator('#campaign-min-orders').fill('1000');
 const submissions=[];
 await page.route('**/api/vouchers',async route=>{
  const body=route.request().postDataJSON();if(body?.action!=='generateCampaign')return route.continue();
  submissions.push(body);
  if(submissions.length===1){const response=await route.fetch();expect(response.ok()).toBe(true);return route.abort('failed');}
  return route.continue();
 });
 const button=page.locator('[data-random-design-form] button[type="submit"]');await button.click();
 await expect(page.locator('.v-toast')).toHaveText('Voucher sementara tidak tersedia. Coba lagi nanti.');await expect(button).toBeEnabled();
 await button.click();await expect(page.locator('.v-toast')).toHaveText('1 kode dan kampanye hadiah berhasil diterbitkan.');
 expect(submissions).toHaveLength(2);expect(submissions[1]).toEqual(submissions[0]);
 const state=await page.evaluate(()=>window.BusipitVouchers.api('admin')),campaigns=state.campaigns.filter(c=>c.name===name);
 expect(campaigns).toHaveLength(1);expect(state.issuances.filter(v=>campaigns[0].pool.includes(v.id))).toHaveLength(1);
});
