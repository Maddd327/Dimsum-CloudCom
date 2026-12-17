import {test,expect,seed,fillCustomer,layout,screenshot} from './helpers.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
import {randomUUID} from 'node:crypto';
const password='isolated-test-password';
let adminCookie;
async function api(page,action,data={}){return page.evaluate(async({action,data})=>{const r=await window.BusipitVouchers.api(action,data);return r;},{action,data});}
async function issue(page,overrides={}){if(adminCookie)await page.context().addCookies([adminCookie]);else{await api(page,'login',{email:'qa@example.test',password});adminCookie=(await page.context().cookies()).find(c=>c.name==='busipit_admin');}const now=Date.now(),code='QA-'+randomUUID().slice(0,8).toUpperCase();const {draft}=await api(page,'draft',{voucher:{name:'QA voucher',type:'pack',scope:'selected',products:['rasa-ayam'],amount:4000,minPacks:1,maxPacks:2,minSpend:0,quota:10,durationMs:7200000,start:now-1000,end:now+86400000,codeMode:'manual',codeCount:1,code,...overrides}});return (await api(page,'generate',{ids:[draft.id],key:randomUUID()})).issuances[0];}
async function wallet(page){await page.getByRole('button',{name:/^(Voucher Saya|Pilih voucher)\b/}).first().click();await expect(page.locator('#real-wallet')).toBeVisible();await expect(page.locator('[data-real-wallet-list]')).toHaveAttribute('aria-busy','false');}
async function code(page,v){await page.locator('#real-code').fill(v.code);await page.locator('[data-real-code] button').click();await expect(page.locator('#real-detail')).toBeVisible();await page.locator('#real-detail [data-real-claim]').click();await expect(page.locator('#real-wallet')).toBeVisible();await expect(page.locator('#real-wallet')).toContainText(v.code);}
test('live checkout-first voucher, 168000 QRIS, reload, confirmation and history',async({page},info)=>{
 await seed(page,{cart:[{id:'rasa-ayam',qty:5}]});await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);
 await page.goto('/cart.html');await fillCustomer(page);await wallet(page);await code(page,v);await page.locator(`[data-real-use="${v.id}"]`).click();await expect(page.locator('[data-cart-total]')).toContainText('168.000');await expect(page.locator('[data-cart-reseller-summary]')).toContainText('Voucher berlaku untuk 2 pack');
 await page.locator('#real-wallet [data-real-close]').click();await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);await expect(page.locator('[data-payment-content]')).toBeVisible();const id=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('dimsumBusipitPendingOrderV1')).serverOrderId);const before=await api(page,'order',{id});await page.reload();await expect(page.locator('[data-payment-content]')).toBeVisible();const after=await api(page,'order',{id});expect(after.order.expiresAt).toBe(before.order.expiresAt);
 await expect(page.locator('[data-payment-total]').first()).toContainText('168.000');await screenshot(page,'live-voucher-qris',info.project.name);await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);const message=await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'));expect(message).toContain(v.code);expect(message).toContain('2 pack × Rp 4.000');expect(message).toContain('168.000');
 await page.goto('/riwayat-voucher.html');await page.evaluate(()=>window.BusipitVouchers.ready);await expect(page.locator('[data-voucher-history]')).toContainText(v.code);await page.locator(`[data-real-reopen="${id}"]`).click();expect(await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'))).toBe(message);const state=await api(page,'wallet');expect(state.claims.filter(c=>c.issuanceId===v.id&&c.status==='used')).toHaveLength(1);
});
test('homepage shipping claim, popup terms, COD and separate shipping benefit',async({page})=>{
 await seed(page,{cart:[{id:'rasa-ayam',qty:10}]});await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page,{name:'Gratis ongkir Surabaya QA',type:'shipping',amount:0,scope:'all',regions:['Surabaya'],public:true,minPacks:10});await page.reload();await expect(page.locator(`[data-real-claim="${v.id}"]`)).toBeVisible();await page.locator(`[data-real-claim="${v.id}"]`).click();await expect(page.locator('#real-wallet')).toBeVisible();await page.locator(`[data-real-use="${v.id}"]`).click();await page.goto('/cart.html');await fillCustomer(page);await page.locator('#voucher-region').fill('Surabaya');await page.locator('#payment').selectOption('COD');await page.locator('#voucher-region').blur();await expect(page.locator('[data-cart-total]')).toContainText('340.000');await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);const text=await page.evaluate(()=>new URL(window.__waCalls[0]).searchParams.get('text'));expect(text).toContain('Gratis ongkir');expect(text).toContain(v.code);expect(text).toContain('COD');
});
test('compact real wallet across devices, three owned cards and separate detail',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);for(let i=0;i<3;i++){const v=await issue(page,{code:'LONGCODE'+randomUUID().replaceAll('-','').slice(0,22)});await api(page,'claim',{id:v.id});}await wallet(page);await expect(page.locator('#real-wallet .v-ticket')).toHaveCount(3);
 for(const width of [320,360,375,390,393,412,430,520,600,768,820,900,1024,1280,1366,1440,1920]){await page.setViewportSize({width,height:844});await layout(page);const measurements=await page.locator('#real-wallet').evaluate(el=>{const r=el.getBoundingClientRect(),cards=[...el.querySelectorAll('.v-ticket')].map(c=>{const b=c.getBoundingClientRect();return {height:b.height,bottom:b.bottom};});return {width:r.width,height:r.height,cards,bodyBottom:el.querySelector('.v-dialog__body').getBoundingClientRect().bottom};});expect(measurements.width).toBeLessThanOrEqual(360);expect(measurements.height).toBeLessThanOrEqual(440);for(const c of measurements.cards)expect(c.height).toBeLessThanOrEqual(90);if(width===390){for(const c of measurements.cards)expect(c.bottom).toBeLessThanOrEqual(measurements.bodyBottom);await screenshot(page,'live-compact-wallet-390',info.project.name);}}
 await page.locator('#real-wallet [data-real-detail]').first().click();await expect(page.locator('#real-detail')).toBeVisible();await expect(page.locator('#real-detail')).toContainText('Satu klaim');await page.locator('#real-detail [data-real-wallet]').click();await expect(page.locator('#real-wallet')).toBeVisible();await page.setViewportSize({width:844,height:390});await layout(page);await page.keyboard.press('Escape');
});
test('admin real login, draft, edit, generate, pause and unauthorized API',async({page},info)=>{
 await page.goto('/admin-voucher.html');await page.locator('#admin-email').fill('qa@example.test');await page.locator('#admin-password').fill(password);await page.locator('[data-login-design] button').click();await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="create"]').first().click();const code='UI-'+randomUUID().slice(0,8).toUpperCase();await page.locator('#voucher-name').fill('UI QA '+code);await page.locator('#voucher-code-mode').selectOption('manual');await page.locator('#voucher-code').fill(code);await page.locator('[data-add-draft]').click();const draft=page.locator('.v-draft').filter({hasText:code});await expect(draft).toBeVisible();await draft.locator('[data-real-edit]').click();await page.locator('#voucher-amount').fill('5000');await page.locator('[data-add-draft]').click();await expect(draft).toContainText('5.000');await page.locator('[data-generate-demo]').click();const tile=page.locator('[data-admin-voucher-list] .v-admin-voucher').filter({hasText:code});await expect(tile).toBeVisible();await tile.locator('[data-real-admin-detail]').click();await expect(page.locator('#admin-detail')).toContainText('5.000');await page.locator('[data-admin-close]').click();page.once('dialog',d=>d.accept());await tile.locator('[data-real-admin-stop]').click();await expect(tile).toHaveCount(0);await page.locator('[data-voucher-filter]').selectOption('paused');await expect(tile).toContainText('Klaim dihentikan');await screenshot(page,'live-admin',info.project.name);await page.locator('[data-leave-admin]').click();await expect(page.locator('[data-admin-login]')).toBeVisible();const response=await page.request.get('/api/vouchers?action=admin');expect(response.status()).toBe(401);
});
test('random reward refresh has no extra draw; API failure preserves ownership',async({page})=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);const {campaign}=await api(page,'campaign',{campaign:{name:'Undian QA',pool:[v.id],quota:1,probability:1000000,periodMs:7*86400000,start:Date.now()-1000,end:Date.now()+86400000}});const a=await api(page,'draw',{id:campaign.id});await page.reload();await page.evaluate(()=>window.BusipitVouchers.ready);const b=await api(page,'draw',{id:campaign.id});expect(b.attempt.id).toBe(a.attempt.id);expect(b.repeated).toBe(true);const before=await api(page,'wallet');await wallet(page);await page.route('**/api/vouchers',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Gangguan uji'})}));await page.locator('#real-code').fill('UNKNOWN');await page.locator('[data-real-code] button').click();await expect(page.locator('[data-voucher-status]')).toContainText('Gangguan uji');await page.unroute('**/api/vouchers');const after=await api(page,'wallet');expect(after.claims.map(c=>c.id)).toEqual(before.claims.map(c=>c.id));
});
test('two tabs share QRIS hold and a lost confirmation response can be retried safely',async({page,context})=>{
 await seed(page,{cart:[{id:'rasa-ayam',qty:5}]});await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);await api(page,'claim',{id:v.id});await page.goto('/cart.html');await fillCustomer(page);await wallet(page);await page.locator(`[data-real-use="${v.id}"]`).click();await page.locator('#real-wallet [data-real-close]').click();await page.locator('[data-checkout-button]').click();await expect(page).toHaveURL(/pembayaran.html/);await expect(page.locator('[data-payment-content]')).toBeVisible();const id=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('dimsumBusipitPendingOrderV1')).serverOrderId),initial=await api(page,'order',{id});
 const second=await context.newPage();await second.goto('/pembayaran.html');await expect(second.locator('[data-payment-content]')).toBeVisible();const retrieved=await second.evaluate(id=>window.BusipitVouchers.api('order',{id}),id);expect(retrieved.order.expiresAt).toBe(initial.order.expiresAt);await second.close();
 let lost=false;await page.route('**/api/vouchers',async route=>{const data=route.request().postDataJSON();if(!lost&&data?.action==='confirm'){lost=true;await route.fetch();await route.abort('failed');}else await route.continue();});await page.locator('[data-checkout-button]').click();await expect(page.locator('[data-checkout-button]')).toBeEnabled();expect(await page.evaluate(()=>window.__waCalls.length)).toBe(0);await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);await page.unroute('**/api/vouchers');const end=await api(page,'order',{id});expect(end.order.status).toBe('confirmed');expect((await api(page,'wallet')).claims.filter(c=>c.issuanceId===v.id&&c.status==='used')).toHaveLength(1);
});
test('live wallet and admin form preserve accessibility',async({page})=>{
 const axe=async()=>{await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});const violations=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));expect(violations).toEqual([]);};
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);await api(page,'claim',{id:v.id});await wallet(page);await axe();await page.keyboard.press('Escape');await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="create"]').first().click();await axe();
});
test('a later identical COD checkout creates a new order, while immediate retries reuse one',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(crypto,'randomUUID',{value:undefined,configurable:true}));await seed(page,{order:true});await page.goto('/cart.html');await fillCustomer(page);await page.locator('#payment').selectOption('COD');await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(1);const first=await api(page,'wallet');expect(first.orders).toHaveLength(1);expect(await page.evaluate(()=>sessionStorage.getItem('dimsumBusipitPendingOrderV1'))).toBe(null);expect(await page.evaluate(()=>localStorage.getItem('busipitPendingOrder'))).toBe(null);
 await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(2);expect((await api(page,'wallet')).orders).toHaveLength(1);
 await expect.poll(()=>page.evaluate(()=>Date.now()-JSON.parse(localStorage.getItem('busipitVoucherCheckout')).completedAt)).toBeGreaterThan(1500);await page.locator('[data-checkout-button]').click();await expect.poll(()=>page.evaluate(()=>window.__waCalls.length)).toBe(3);const later=await api(page,'wallet');expect(later.orders).toHaveLength(2);expect(new Set(later.orders.map(o=>o.reference)).size).toBe(2);
});
test('wallet loading prevents a fast tap from being lost during a refresh',async({page})=>{
 await seed(page,{cart:[{id:'rasa-ayam',qty:5}]});await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);await api(page,'claim',{id:v.id});await page.goto('/cart.html');await page.evaluate(()=>window.BusipitVouchers.ready);
 await page.route('**/api/vouchers',async route=>{if(route.request().postDataJSON()?.action==='quote')await new Promise(resolve=>setTimeout(resolve,500));await route.continue();});await page.locator('.v-checkout-voucher').click();await expect(page.locator('[data-real-wallet-list]')).toHaveAttribute('aria-busy','true');await expect(page.locator(`[data-real-use="${v.id}"]`)).toBeDisabled();await page.locator(`[data-real-use="${v.id}"]`).click();await expect(page.locator('[data-cart-total]')).toContainText('168.000');await expect(page.locator('[data-real-wallet-list]')).toHaveAttribute('aria-busy','false');
});

test('wallet network failure uses a short customer message and recovers on reopening',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);
 await page.route('**/api/vouchers?action=wallet',route=>route.abort('failed'));
 await wallet(page);
 await expect(page.locator('[data-voucher-status]')).toHaveText('Voucher sementara tidak tersedia. Coba lagi nanti.');
 await expect(page.locator('#real-wallet')).not.toContainText('Failed to fetch');
 await expect(page.locator('#real-wallet')).not.toContainText('Maks. 2 voucher produk');
 await expect(page.locator('#real-wallet')).not.toContainText('Masukkan kode voucher.');
 await layout(page);await screenshot(page,'wallet-network-unavailable',info.project.name);
 await page.locator('#real-wallet [data-real-close]').click();
 await page.unroute('**/api/vouchers?action=wallet');await wallet(page);
 await expect(page.locator('[data-voucher-status]')).toBeHidden();
 await expect(page.locator('[data-real-wallet-list]')).toHaveText('Belum ada voucher aktif.');
});

test('initial voucher connection failure can retry without reloading or hiding invalid-code feedback',async({page})=>{
 await page.route('**/api/vouchers?action=bootstrap',route=>route.abort('failed'));
 await page.goto('/index.html');
 await page.evaluate(()=>window.BusipitVouchers.ready.catch(()=>null));
 await wallet(page);await expect(page.locator('[data-voucher-status]')).toHaveText('Voucher sementara tidak tersedia. Coba lagi nanti.');
 await page.locator('#real-wallet [data-real-close]').click();
 await page.unroute('**/api/vouchers?action=bootstrap');await wallet(page);
 await expect(page.locator('[data-voucher-status]')).toBeHidden();
 await page.locator('#real-code').fill('DOES-NOT-EXIST');await page.locator('[data-real-code] button').click();
 await expect(page.locator('[data-voucher-status]')).toBeVisible();
 await expect(page.locator('[data-voucher-status]')).toContainText(/kode|voucher/i);
 await expect(page.locator('[data-voucher-status]')).not.toContainText('sementara tidak tersedia');
 await expect(page.locator('[data-real-code] button')).toBeEnabled();
});

test('admin connection badge tracks server errors, offline recovery and compact layouts',async({page,context},info)=>{
 await page.goto('/admin-voucher.html');
 await page.locator('#admin-email').fill('qa@example.test');await page.locator('#admin-password').fill(password);await page.locator('[data-login-design] button').click();
 await expect(page.locator('[data-admin-shell]')).toBeVisible();
 const status=page.locator('.v-admin-topbar [data-admin-connection]');
 await expect(status).toHaveAttribute('data-admin-connection','connected');
 for(const width of [320,390,600,820,1440]){await page.setViewportSize({width,height:844});await layout(page);await expect(status).toBeVisible();}
 await page.setViewportSize({width:390,height:844});await screenshot(page,'admin-server-connected',info.project.name);
 await page.route('**/api/vouchers',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'SERVER',error:'Gangguan server uji'})}));
 await page.locator('[data-admin-nav="create"]').first().click();await page.locator('#voucher-amount').fill('6000');
 await expect(status).toHaveAttribute('data-admin-connection','disconnected');await expect(status).toHaveText('Server tidak tersedia');
 await page.unroute('**/api/vouchers');await page.locator('#voucher-amount').fill('7000');await expect(status).toHaveAttribute('data-admin-connection','connected');
 await context.setOffline(true);await expect(status).toHaveAttribute('data-admin-connection','offline');await expect(status).toHaveText('Tidak ada internet');
 await context.setOffline(false);await expect(status).toHaveAttribute('data-admin-connection','connected');
 // Blurring the edited field schedules an existing debounced price simulation.
 // Drain that request before measuring traffic while the panel is idle.
 const blurPreview=page.waitForResponse(response=>response.url().endsWith('/api/vouchers')&&response.request().method()==='POST'&&response.request().postDataJSON()?.action==='preview');
 await page.locator('[data-admin-nav="overview"]').first().click();await (await blurPreview).finished();
 let idleRequests=0;const count=()=>idleRequests++;page.on('request',count);await page.waitForTimeout(1200);page.off('request',count);expect(idleRequests).toBe(0);
});

test('admin connection badge reports a slow request and recovers without changing the draft',async({page},info)=>{
 await page.goto('/admin-voucher.html');await page.locator('#admin-email').fill('qa@example.test');await page.locator('#admin-password').fill(password);await page.locator('[data-login-design] button').click();
 await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="create"]').first().click();
 const status=page.locator('.v-admin-topbar [data-admin-connection]');await expect(status).toHaveAttribute('data-admin-connection','connected');
 const slowPreview=async route=>{if(route.request().method()==='POST'&&route.request().postDataJSON()?.action==='preview')await new Promise(resolve=>setTimeout(resolve,4250));await route.continue();};
 await page.route('**/api/vouchers',slowPreview);
 await page.locator('#voucher-amount').fill('9000');await expect(status).toHaveAttribute('data-admin-connection','slow');await expect(status).toHaveText('Koneksi lambat');
 await screenshot(page,'admin-server-slow',info.project.name);await page.unroute('**/api/vouchers',slowPreview);
 await page.locator('#voucher-amount').fill('4000');await expect(status).toHaveAttribute('data-admin-connection','connected');
 const state=await api(page,'admin');expect(state.drafts.some(d=>d.amount===9000)).toBe(false);
});

test('checkout explains the total pack limit and offers only a fitting voucher',async({page},info)=>{
 await seed(page,{cart:[{id:'rasa-ayam',qty:2}]});await page.evaluate(()=>window.BusipitVouchers.ready);
 const v=await issue(page,{maxOrderPacks:1,maxPacks:1});await api(page,'claim',{id:v.id});await page.goto('/cart.html');await page.evaluate(()=>window.BusipitVouchers.ready);
 await expect(page.locator('[data-voucher-match]')).toBeHidden();await wallet(page);
 const ticket=()=>page.locator('#real-wallet .v-ticket').filter({hasText:v.code});
 await expect(ticket()).toContainText('Pesanan harus 1 pack total');await expect(ticket()).toContainText('Maksimal 1 pack pesanan.');await expect(ticket().locator('[data-real-use]')).toBeDisabled();
 await page.setViewportSize({width:390,height:844});await layout(page);await screenshot(page,'voucher-max-order-explained',info.project.name);
 await expect(page.locator('#real-wallet [data-real-tab="history"]')).toHaveCount(0);
 await page.locator('#real-wallet [data-real-close]').click();await page.locator('[data-cart-list] [data-quantity-action="decrease"]').first().click();
 await expect(page.locator('[data-voucher-match]')).toBeVisible();await expect(page.locator('[data-voucher-match]')).toContainText('4.000');
 await screenshot(page,'checkout-matching-voucher',info.project.name);await page.locator('[data-voucher-match]').click();await expect(ticket().locator('[data-real-use]')).toBeEnabled();await ticket().locator('[data-real-use]').click();
 await expect(page.locator('[data-cart-total]')).toContainText('33.000');await expect(ticket()).toContainText('Dipakai untuk 1 pack');await page.locator('#real-wallet [data-real-close]').click();
 await page.locator('[data-cart-list] [data-quantity-action="increase"]').first().click();await expect(page.locator('[data-checkout-voucher-notice]')).toContainText('Maksimal 1 pack');await expect(page.locator('[data-cart-total]')).toContainText('74.000');await expect(page.locator('[data-cart-reseller-summary]')).toBeHidden();await expect(page.locator('[data-voucher-match]')).toBeHidden();
 expect((await api(page,'wallet')).claims.find(c=>c.issuanceId===v.id).status).toBe('active');
});

test('admin help, active list, archive and code reissue preserve existing customer rights',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);const old=await issue(page,{codeMode:'manual',code:'ARCHIVE-'+randomUUID().slice(0,8).toUpperCase()});await api(page,'claim',{id:old.id});
 await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="create"]').first().click();
 const help=page.locator('#voucher-max-order').locator('..').locator('.v-field-help');await help.locator('button').click();await expect(help.locator('[role="note"]')).toBeVisible();await expect(help).toContainText('termasuk produk lain');await expect(help).toContainText('Kosongkan');
 await page.setViewportSize({width:390,height:844});await layout(page);await screenshot(page,'admin-pack-help',info.project.name);
 await page.locator('[data-admin-nav="vouchers"]').first().click();await expect(page.locator('[data-voucher-filter]')).toHaveValue('active');const tile=()=>page.locator('[data-admin-voucher-list] .v-admin-voucher').filter({hasText:old.code});await expect(tile()).toBeVisible();page.once('dialog',d=>d.accept());await tile().locator('[data-real-admin-archive]').click();await expect(tile()).toHaveCount(0);
 await page.reload();await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="vouchers"]').first().click();await expect(tile()).toHaveCount(0);await page.locator('[data-voucher-filter]').selectOption('archived');await expect(tile()).toContainText('Diarsipkan');await expect(tile().locator('[data-real-admin-stop]')).toHaveCount(0);
 const newer=await issue(page,{codeMode:'manual',code:old.code});expect(newer.id).not.toBe(old.id);
 await page.locator('[data-voucher-filter]').selectOption('active');await page.reload();await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="vouchers"]').first().click();await expect(tile()).toHaveCount(1);
 const q=await api(page,'quote',{items:[{id:'rasa-ayam',qty:1}],vouchers:[old.id]});expect(q.pricing.total).toBe(33000);
});

test('separate voucher history supports direct URLs, refresh, network recovery and accessibility',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);await api(page,'claim',{id:v.id});const order=(await api(page,'createOrder',{key:randomUUID(),items:[{id:'rasa-ayam',qty:1}],vouchers:[v.id],method:'COD',customer:{customerName:'QA',customerPhone:'08000000000',pickup:'pickup',note:'-'}})).order;await api(page,'confirm',{id:order.id});
 await page.locator('.site-footer a[href="riwayat-voucher.html"]').click();await expect(page).toHaveURL(/riwayat-voucher.html/);await expect(page.locator('[data-voucher-history]')).toContainText(v.code);await expect(page.locator('[data-voucher-order-history]')).toContainText('33.000');await page.reload();await expect(page.locator('[data-voucher-history]')).toContainText(v.code);
 for(const width of [320,360,390,430,600,768,820,1024,1366,1920]){await page.setViewportSize({width,height:844});await layout(page);}await page.setViewportSize({width:390,height:844});await screenshot(page,'separate-voucher-history',info.project.name);
 await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});expect(await page.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>v.id))).toEqual([]);
 await page.route('**/api/vouchers?action=wallet',route=>route.abort('failed'));await page.locator('[data-history-retry]').click();await expect(page.locator('[data-history-status]')).toContainText('Voucher sementara tidak tersedia');await expect(page.locator('[data-voucher-history]')).toContainText(v.code);await page.unroute('**/api/vouchers?action=wallet');await page.locator('[data-history-retry]').click();await expect(page.locator('[data-history-status]')).toBeHidden();
});

test('admin question icons keep paired inputs aligned when help is open',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);await api(page,'login',{email:'qa@example.test',password});await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="create"]').first().click();
 await expect(page.getByText('Apa artinya?',{exact:true})).toHaveCount(0);
 for(const width of [320,390,600,820,1024,1440]){
  await page.setViewportSize({width,height:900});const button=page.getByRole('button',{name:'Penjelasan Maks. pack pesanan',exact:true});await button.scrollIntoViewIfNeeded();
  const boxes=()=>page.locator('#voucher-min-pack, #voucher-max-order').evaluateAll(inputs=>inputs.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
  const before=await boxes();expect(Math.abs(before[0].height-before[1].height)).toBeLessThan(1);await button.click();await expect(button).toHaveAttribute('aria-expanded','true');expect(await boxes()).toEqual(before);
  const popup=page.locator('#voucher-max-order-help');await expect(popup).toBeVisible();const r=await popup.boundingBox();expect(r.x).toBeGreaterThanOrEqual(15);expect(r.x+r.width).toBeLessThanOrEqual(width-15);expect(r.y+r.height).toBeLessThanOrEqual(900-15);await layout(page);
  if(width===390||width===1440)await screenshot(page,'admin-question-icon-'+width,info.project.name);
  await page.keyboard.press('Escape');await expect(popup).toBeHidden();await expect(button).toBeFocused();
 }
 const quota=page.getByRole('button',{name:'Penjelasan Kuota browser / kode',exact:true});await quota.click();await expect(page.locator('#voucher-quota-help')).toBeVisible();await page.locator('#voucher-code-count').click();await expect(page.locator('#voucher-quota-help')).toBeHidden();
 await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});const violations=await page.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}})).violations);expect(violations).toEqual([]);
});

test('voucher bootstrap, claim, checkout wallet and apply avoid duplicate requests',async({page})=>{
 const actions=[];page.on('request',r=>{const url=new URL(r.url());if(url.pathname!=='/api/vouchers')return;actions.push(r.method()==='POST'?r.postDataJSON().action:url.searchParams.get('action'));});
 await seed(page,{cart:[{id:'rasa-ayam',qty:1}]});await page.evaluate(()=>window.BusipitVouchers.ready);expect(actions.filter(a=>a==='bootstrap')).toHaveLength(1);expect(actions.filter(a=>a==='wallet')).toHaveLength(0);
 const v=await issue(page);await wallet(page);actions.length=0;await code(page,v);expect(actions.filter(a=>a==='check')).toHaveLength(1);expect(actions.filter(a=>a==='claim')).toHaveLength(1);expect(actions.filter(a=>a==='wallet')).toHaveLength(0);
 await page.goto('/cart.html');await page.evaluate(()=>window.BusipitVouchers.ready);actions.length=0;await wallet(page);expect(actions.filter(a=>a==='quote')).toHaveLength(1);expect(actions.filter(a=>a==='wallet')).toHaveLength(0);
 actions.length=0;await page.locator(`[data-real-use="${v.id}"]`).click();await expect(page.locator('[data-cart-total]')).toContainText('33.000');expect(actions.filter(a=>a==='quote')).toHaveLength(1);expect(actions.filter(a=>a==='wallet')).toHaveLength(0);
 actions.length=0;await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();expect(actions.filter(a=>a==='session')).toHaveLength(1);expect(actions.filter(a=>a==='admin')).toHaveLength(0);
});

test('admin keeps fully claimed and used vouchers until the claim deadline then shows history',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);
 const v=await issue(page,{quota:1,end:Date.now()+2*86400000});await api(page,'claim',{id:v.id});
 const {order}=await api(page,'createOrder',{key:randomUUID(),items:[{id:'rasa-ayam',qty:1}],vouchers:[v.id],method:'COD',customer:{customerName:'QA',customerPhone:'08000000000',pickup:'pickup',note:'-'}});await api(page,'confirm',{id:order.id});
 await page.clock.install();await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="vouchers"]').first().click();
 const tile=page.locator('[data-admin-voucher-list] .v-admin-voucher').filter({hasText:v.code});
 await expect(tile).toBeVisible();await expect(tile).toContainText('Kuota habis');await expect(tile).toContainText('1 terpakai');await expect(tile).toContainText('Klaim sampai');
 for(const width of [320,390,600,820,1440]){await page.setViewportSize({width,height:844});await layout(page);}
 await screenshot(page,'admin-fully-claimed',info.project.name);
 await expect(page.locator('[data-admin-simulation]')).toContainText('Simulasi dari server');await page.clock.fastForward(v.end-await page.evaluate(()=>window.BusipitVouchers.now())+1000);await expect(tile).toHaveCount(0);await page.locator('[data-admin-nav="history"]').first().click();const past=page.locator('[data-admin-closed-vouchers] .v-admin-voucher').filter({hasText:v.code});await expect(past).toBeVisible();await expect(past).toContainText('Masa klaim berakhir');
 await screenshot(page,'admin-expired-history',info.project.name);expect((await api(page,'wallet')).claims.find(c=>c.issuanceId===v.id).status).toBe('used');
});

test('admin stop moves vouchers to history and reopening preserves claimed rights',async({page},info)=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page);await api(page,'claim',{id:v.id});
 await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="vouchers"]').first().click();const tile=page.locator('[data-admin-voucher-list] .v-admin-voucher').filter({hasText:v.code});page.once('dialog',d=>d.accept());await tile.locator('[data-real-admin-stop]').click();await expect(tile).toHaveCount(0);
 await page.locator('[data-admin-nav="history"]').first().click();const past=page.locator('[data-admin-closed-vouchers] .v-admin-voucher').filter({hasText:v.code});await expect(past).toBeVisible();await expect(past).toContainText('Klaim dihentikan');expect((await api(page,'quote',{items:[{id:'rasa-ayam',qty:1}],vouchers:[v.id]})).pricing.total).toBe(33000);
 for(const width of [320,360,390,430,600,768,820,1024,1440,1920]){await page.setViewportSize({width,height:844});await layout(page);}
 await page.setViewportSize({width:390,height:844});await screenshot(page,'admin-stopped-history',info.project.name);
 const axe=await page.evaluate(async source=>{(0,eval)(source);return await window.axe.run({exclude:[['[data-admin-details]']]},{runOnly:['wcag2a','wcag2aa']});},require('node:fs').readFileSync(require.resolve('axe-core/axe.min.js'),'utf8'));expect(axe.violations).toEqual([]);
 page.once('dialog',d=>d.accept());await past.locator('[data-real-admin-stop]').click();await expect(past).toHaveCount(0);await page.locator('[data-admin-nav="vouchers"]').first().click();await expect(tile).toBeVisible();
});

test('admin history clears at 14 days using local time without polling or losing old issuance rights',async({page})=>{
 await page.goto('/index.html');await page.evaluate(()=>window.BusipitVouchers.ready);const v=await issue(page,{durationMs:30*86400000,end:Date.now()+40*86400000});await api(page,'claim',{id:v.id});await api(page,'update',{id:v.id,changes:{enabled:false}});
 await page.clock.install();await page.goto('/admin-voucher.html');await expect(page.locator('[data-admin-shell]')).toBeVisible();await page.locator('[data-admin-nav="history"]').first().click();const past=page.locator('[data-admin-closed-vouchers] .v-admin-voucher').filter({hasText:v.code});await expect(past).toBeVisible();
 let requests=0;page.on('request',r=>{if(r.url().includes('/api/vouchers'))requests++;});
 await page.clock.fastForward(13*86400000);await expect(past).toBeVisible();await page.clock.fastForward(86400000+1000);await expect(past).toHaveCount(0);await expect(page.locator('[data-admin-history]')).not.toContainText(v.code);expect(requests).toBe(0);
 expect((await api(page,'quote',{items:[{id:'rasa-ayam',qty:1}],vouchers:[v.id]})).pricing.total).toBe(33000);
});
