import { test, expect, CART, ORDER } from './helpers.mjs';
import { mkdir } from 'node:fs/promises';

const widths = [320, 360, 375, 390, 393, 412, 430, 520, 600, 768, 820, 900, 1024, 1100, 1280, 1366, 1440, 1920];
async function fits(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const problems = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const issues = [];
    if (document.documentElement.scrollWidth > width + 1) issues.push('document overflow');
    for (const node of document.querySelectorAll('.v-card,.v-ticket,.v-dialog[open],.v-admin-voucher,.v-login,.v-field-pair,.v-totals,.v-dialog__head,.v-wallet-tabs,.v-code-form')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.left < -1 || box.right > width + 1 || node.scrollWidth > node.clientWidth + 1) issues.push(`${node.className}: overflow`);
    }
    for (const node of document.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')) {
      const box = node.getBoundingClientRect();
      if (node.type === 'checkbox' || !box.width || !box.height) continue;
      if (box.width < 43 || box.height < 43) issues.push(`${node.textContent || node.id}: touch target`);
    }
    const dialog = document.querySelector('dialog[open]');
    if (dialog) {
      const box = dialog.getBoundingClientRect();
      if (box.top < -1 || box.bottom > innerHeight + 1) issues.push('dialog outside viewport');
      if (!dialog.contains(document.activeElement)) issues.push('focus outside modal');
      if (document.body.dataset.voucherPreview === 'customer') {
        if (box.width > 361 || box.height > Math.min(440, innerHeight * .62) + 1) issues.push('customer popup too large');
        if (Math.abs(box.top - (innerHeight - box.height) / 2) > 2) issues.push('customer popup not vertically centered');
        for (const card of dialog.querySelectorAll('.v-ticket')) {
          if (card.getBoundingClientRect().height > 104) issues.push('voucher row too tall');
        }
      }
    }
    return issues;
  });
  expect(problems).toEqual([]);
}
async function shot(page, name, project) {
  if (!['chromium', 'android-chrome', 'ios-safari'].includes(project)) return;
  const dir = `.data/audit/voucher-ui/${project}`;
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => { document.querySelector('.v-toast').hidden = true; });
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: !(await page.locator('dialog[open]').count()) });
}

test('customer views, wallet, gift and no real checkout side effects', async ({ page }, info) => {
  const mutations = [];
  page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) mutations.push(request.url()); });
  await page.goto('/voucher-preview.html');
  const initial = await page.evaluate(({ CART, ORDER }) => [localStorage.getItem(CART), sessionStorage.getItem(ORDER)], { CART, ORDER });
  await shot(page, 'home', info.project.name);
  await page.locator('.v-wallet-button').click();
  await expect(page.locator('#v-wallet')).toBeVisible();
  await fits(page);
  await shot(page, 'wallet', info.project.name);
  await page.locator('#v-wallet [data-ticket-detail]').first().click();
  await expect(page.locator('#v-detail')).toBeVisible();
  await expect(page.locator('#v-detail')).toContainText('voucher menggantikan potongan reseller');
  await fits(page);
  await page.locator('#v-detail [data-open-wallet]').click();
  await expect(page.locator('#v-wallet')).toBeVisible();
  await page.locator('[data-wallet-tab="history"]').click();
  await page.locator('[data-history-detail="used"]').click();
  await expect(page.locator('#v-detail')).toContainText('CONTOH-1012-01');
  await page.locator('[data-demo-reopen]').click();
  await expect(page.locator('.v-toast')).toContainText('Tidak mengirim');
  await page.keyboard.press('Escape');
  await page.locator('[data-open-gift]').click();
  await expect(page.locator('#v-gift')).toBeVisible();
  await fits(page);
  await shot(page, 'gift', info.project.name);
  await page.locator('#v-gift [data-open-wallet]').click();
  await expect(page.locator('#v-wallet')).toBeVisible();
  await page.locator('#v-wallet [data-close-dialog]').click();
  await page.locator('.v-view-switch [data-customer-view="checkout"]').click();
  await shot(page, 'checkout', info.project.name);
  await page.locator('[data-preview-pay]').click();
  await expect(page.locator('[data-customer-panel="payment"]')).toBeVisible();
  await shot(page, 'qris', info.project.name);
  await page.locator('[data-demo-confirm]').click();
  await expect(page.locator('#v-detail')).toContainText('Rp168.000');
  expect(await page.evaluate(() => window.__waCalls)).toEqual([]);
  expect(await page.evaluate(({ CART, ORDER }) => [localStorage.getItem(CART), sessionStorage.getItem(ORDER)], { CART, ORDER })).toEqual(initial);
  expect(mutations).toEqual([]);
});

test('wallet invalid code and empty-state UI', async ({ page }) => {
  await page.goto('/voucher-preview.html');
  await page.locator('.v-wallet-button').click();
  await page.locator('#v-code').fill('<script>alert(1)</script>');
  await page.locator('[data-code-form] button').click();
  await expect(page.locator('.v-toast')).toContainText('tidak tersedia');
  await page.locator('#v-code').fill('AYAMHEMAT');
  await page.locator('[data-code-form] button').click();
  await expect(page.locator('.v-toast')).toContainText('sudah kamu klaim');
  await page.locator('[data-wallet-empty-demo]').click();
  await expect(page.locator('[data-wallet-list]')).toContainText('Belum ada voucher');
  await page.locator('[data-wallet-list] [data-wallet-tab]').click();
  await expect(page.locator('[data-wallet-list] .v-ticket')).toHaveCount(3);
});

test('checking code does not claim until the preview claim button is pressed; modal focus returns', async ({ page }) => {
  await page.goto('/voucher-preview.html');
  const opener = page.locator('.v-wallet-button');
  await opener.click();
  await page.locator('#v-code').fill('BOLAHEMAT');
  await page.locator('[data-code-form] button').click();
  await expect(page.locator('#v-detail')).toBeVisible();
  await expect(page.locator('.v-wallet-button [data-wallet-count]')).toHaveText('3');
  await page.locator('#v-detail [data-demo-claim="bola"]').click();
  await expect(page.locator('#v-wallet')).toBeVisible();
  await expect(page.locator('.v-wallet-button [data-wallet-count]')).toHaveText('4');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('admin login UI, drafts, editable preview, reports and claim pause', async ({ page }, info) => {
  const mutations = [];
  page.on('request', request => { if (!['GET', 'HEAD'].includes(request.method())) mutations.push(request.url()); });
  await page.goto('/admin-voucher-preview.html');
  await expect(page.locator('#admin-password')).toBeDisabled();
  await shot(page, 'login', info.project.name);
  await page.locator('[data-enter-admin]').click();
  await shot(page, 'overview', info.project.name);
  await page.locator('nav [data-admin-nav="create"]').click();
  await shot(page, 'create', info.project.name);
  await page.locator('#voucher-name').fill('Promo UI QA <b>test</b>');
  await page.locator('[data-add-draft]').click();
  await expect(page.locator('[data-draft-list]')).toContainText('Promo UI QA <b>test</b>');
  await expect(page.locator('[data-draft-list] b')).toHaveCount(0);
  await page.locator('[data-edit-draft="0"]').click();
  await page.locator('#voucher-name').fill('Promo UI QA diperbarui');
  await page.locator('[data-add-draft]').click();
  await expect(page.locator('[data-draft-list] .v-draft')).toHaveCount(1);
  await page.locator('[data-generate-demo]').click();
  await page.locator('[data-voucher-search]').fill('Promo UI QA');
  await expect(page.locator('[data-admin-voucher-list] .v-admin-voucher')).toHaveCount(1);
  await page.locator('[data-pause-voucher]').click();
  await expect(page.locator('#v-pause')).toContainText('tetap dapat dipakai');
  await page.locator('[data-confirm-pause]').click();
  await expect(page.locator('[data-admin-voucher-list]')).toContainText('Klaim dihentikan');
  const download = page.waitForEvent('download');
  await page.locator('[data-export-report]').click();
  expect((await download).suggestedFilename()).toBe('contoh-voucher-busipit.csv');
  await page.locator('[data-copy-report]').click();
  await page.waitForFunction(() => document.querySelector('#v-detail').open || !document.querySelector('.v-toast').hidden);
  if (await page.locator('#v-detail').isVisible()) {
    await expect(page.locator('#v-copy-text')).toContainText('LAPORAN VOUCHER CONTOH');
    await page.locator('#v-detail [data-close-dialog]').click();
  }
  await page.locator('nav [data-admin-nav="random"]').click();
  await shot(page, 'random', info.project.name);
  await page.locator('nav [data-admin-nav="history"]').click();
  await shot(page, 'history', info.project.name);
  expect(mutations).toEqual([]);
});

test('customer responsive views and dialogs across widths and landscape', async ({ page }) => {
  await page.goto('/voucher-preview.html');
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    for (const view of ['home', 'checkout', 'payment']) {
      await page.locator(`.v-view-switch [data-customer-view="${view}"]`).click();
      await fits(page);
    }
    await page.locator('.v-wallet-button').click();
    await fits(page);
    await page.locator('#v-wallet [data-close-dialog]').click();
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator('.v-wallet-button').click();
  await fits(page);
});

test('admin responsive panels and form at all widths', async ({ page }) => {
  await page.goto('/admin-voucher-preview.html');
  for (const width of widths) { await page.setViewportSize({ width, height: 844 }); await fits(page); }
  await page.locator('[data-enter-admin]').click();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    for (const panel of ['overview', 'create', 'vouchers', 'random', 'history']) {
      await page.locator(`nav [data-admin-nav="${panel}"]`).click();
      await fits(page);
    }
  }
});

test('all voucher types and manual code UI adapt without hidden required fields', async ({ page }) => {
  await page.goto('/admin-voucher-preview.html');
  await page.locator('[data-enter-admin]').click();
  await page.locator('nav [data-admin-nav="create"]').click();
  for (const type of ['pack', 'percent', 'subtotal', 'shipping', 'shipping-cap']) {
    await page.locator('#voucher-type').selectOption(type);
    if (type.startsWith('shipping')) await page.locator('#voucher-region').fill('Surabaya, Lamongan');
    if (type === 'percent') await expect(page.locator('label[for="voucher-amount"]')).toHaveText('Potongan (%)');
    await page.locator('[data-add-draft]').click();
  }
  await expect(page.locator('[data-draft-list] .v-draft')).toHaveCount(5);
  await page.locator('#voucher-code-mode').selectOption('manual');
  await page.locator('#voucher-code').fill('CONTOH-QA');
  await expect(page.locator('#voucher-code-count')).toHaveValue('1');
  await page.locator('[data-add-draft]').click();
  await expect(page.locator('[data-draft-list] .v-draft')).toHaveCount(6);
  await page.reload();
  await page.locator('[data-enter-admin]').click();
  await page.locator('nav [data-admin-nav="create"]').click();
  await expect(page.locator('[data-draft-list]')).toContainText('Rancangan masih kosong');
});

test('preview accessibility for customer, popup, login and admin form', async ({ page }) => {
  async function audit() {
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
    const issues = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] }
    })).violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })));
    expect(issues).toEqual([]);
  }
  await page.goto('/voucher-preview.html');
  await audit();
  await page.locator('.v-wallet-button').click();
  await audit();
  await page.goto('/admin-voucher-preview.html');
  await audit();
  await page.locator('[data-enter-admin]').click();
  await page.locator('nav [data-admin-nav="create"]').click();
  await audit();
});
