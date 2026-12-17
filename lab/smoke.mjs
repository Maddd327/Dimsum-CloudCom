import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

const verifyWorker = process.argv.includes('--worker');
const [address, onlyInstance] = process.argv.slice(2).filter(argument => argument !== '--worker');
const base = new URL(address || 'http://127.0.0.1:8080');
assert.equal(base.protocol, 'http:');
assert.equal(base.hostname, '127.0.0.1', 'Gunakan gateway lab di 127.0.0.1.');
assert.equal(base.pathname, '/');
assert.ok(!base.username && !base.password && !base.search && !base.hash);
const instances = new Set(['app-a', 'app-b']);
if (onlyInstance) assert.ok(instances.has(onlyInstance), 'Gunakan app-a atau app-b.');

const seen = new Set();
async function request(path, options = {}) {
  const response = await fetch(new URL(path, base), {
    redirect: 'error', signal: AbortSignal.timeout(12000), ...options
  });
  const instance = response.headers.get('x-instance-id');
  assert.ok(instances.has(instance), 'Respons bukan dari replika lab.');
  if (onlyInstance) assert.equal(instance, onlyInstance);
  seen.add(instance);
  return response;
}

const health = await request('/healthz');
assert.equal(health.status, 200);
assert.equal(await health.text(), 'OK');

let input = '';
for await (const chunk of process.stdin) input += chunk;
const password = input.replace(/\r?\n$/, '');
assert.ok(password.length >= 12, 'Masukkan kata sandi admin lab melalui stdin.');
const email = process.env.BUSIPIT_LAB_ADMIN_EMAIL ||
  parseEnv(await readFile(new URL('./.env', import.meta.url), 'utf8')).BUSIPIT_LAB_ADMIN_EMAIL;
assert.ok(email, 'Email admin lab belum disetel.');

class Client {
  cookies = new Map();

  async call(action, { data, query, status = 200 } = {}) {
    const params = new URLSearchParams({ action, ...query });
    const headers = { cookie: [...this.cookies.values()].join('; ') };
    if (data) {
      headers.origin = base.origin;
      headers['content-type'] = 'application/json';
    }
    const response = await request(data ? '/api/vouchers' : '/api/vouchers?' + params, {
      method: data ? 'POST' : 'GET',
      headers,
      body: data ? JSON.stringify({ ...data, action }) : undefined
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const name = pair.split('=')[0];
      this.cookies.set(name, pair);
    }
    const body = await response.json();
    assert.ok([status].flat().includes(response.status), action + ': ' + (body.error || response.status));
    return { body, status:response.status, instance: response.headers.get('x-instance-id') };
  }
}

const pages = ['/', '/katalog.html', '/cart.html', '/pembayaran.html', '/contact.html',
  '/riwayat-voucher.html', '/admin-voucher.html', '/js/data.js', '/assets/Pembayaran/QRIS.jpeg'];
for (const page of pages) {
  const response = await request(page);
  assert.equal(response.status, 200, page);
  assert.ok((await response.arrayBuffer()).byteLength > 0, page);
}

const admin = new Client();
const customer = new Client();
const other = new Client();
await customer.call('bootstrap');
await other.call('bootstrap');
await customer.call('admin', { status: 401 });
const { body: { now } } = await admin.call('bootstrap');
const login = await admin.call('login', { data: { email, password } });
assert.equal(login.body.authenticated, true);
for (let i = 0; i < 4; i++) {
  const session = await admin.call('session');
  assert.equal(session.body.authenticated, true);
  if (onlyInstance || session.instance !== login.instance) break;
  assert.ok(i < 3, 'Sesi belum diperiksa pada replika lain.');
}

const suffix = randomUUID().slice(0, 8);
const voucher = {
  name: 'Voucher Lab ' + suffix, type: 'pack', amount: 4000, maxPacks: 2, quota: 1,
  start: now - 1000, end: now + 3600000, durationMs: 3600000
};
await admin.call('preview', { data: { voucher } });
const { body: { draft } } = await admin.call('draft', { data: { voucher } });
const { body: { issuances: [issued] } } = await admin.call('generate', {
  data: { ids: [draft.id], key: 'issue-' + suffix }
});
await customer.call('check', { data: { code: issued.code } });
await customer.call('claim', { data: { id: issued.id } });
await other.call('claim', { data: { id: issued.id }, status: 404 });

const items = [{ id: 'rasa-ayam', qty: 5 }];
const contact = { customerName: 'Pelanggan Simulasi', customerPhone: '08000000000', pickup: 'pickup' };
const selection = { items, vouchers: [issued.id], pickup: 'pickup' };
const { body: { pricing } } = await customer.call('quote', { data: selection });
assert.equal(pricing.total, 168000);

const cod = { items, customer: contact, method: 'COD', key: 'cod-lab-' + suffix };
const first = await customer.call('createOrder', { data: cod });
const replay = await customer.call('createOrder', { data: cod });
assert.equal(replay.body.order.id, first.body.order.id);
const codConfirmed = await customer.call('confirm', { data: { id: first.body.order.id } });
assert.equal(codConfirmed.body.order.status, 'confirmed');

const { body: { order: reserved } } = await customer.call('createOrder', {
  data: { ...cod, vouchers: [issued.id], method: 'QRIS', key: 'qris-lab-' + suffix }
});
assert.equal(reserved.status, 'reserved');
assert.equal(reserved.pricing.total, 168000);
await other.call('order', { query: { id: reserved.id }, status: 404 });

const fixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/aUAAAAASUVORK5CYII=', 'base64');
const upload = await request('/api/payment-proofs', {
  method: 'POST', headers: { 'content-type': 'image/png' }, body: fixture
});
assert.equal(upload.status, 201);
const { url: proof } = await upload.json();
assert.match(proof, /^\/proof\/[a-f0-9]{48}$/);
for (let i = 0; i < 4; i++) {
  const download = await request(proof);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), fixture);
  if (onlyInstance || download.headers.get('x-instance-id') !== upload.headers.get('x-instance-id')) break;
  assert.ok(i < 3, 'Foto belum dibaca melalui replika lain.');
}

const qris = { id: reserved.id, proof: 'Bukti pembayaran: ' + base.origin + proof };
const [a,b] = await Promise.all([
  customer.call('confirm', { data: qris }),
  customer.call('confirm', { data: qris })
]);
assert.equal(a.body.order.status, 'confirmed');
assert.equal(a.body.order.message, b.body.order.message);
const { body: wallet } = await customer.call('wallet');
assert.ok(wallet.orders.some(order => order.id === reserved.id));
assert.ok(wallet.claims.some(claim => claim.issuanceId === issued.id && claim.status === 'used'));

await customer.call('labOrders', { status: 401 });
const { body: queue } = await admin.call('labOrders', { query: { search: reserved.reference } });
assert.equal(queue.total, 1);
assert.equal(queue.orders[0].paymentStatus, 'review');
assert.equal(queue.orders[0].proofId, proof.slice(-48));
const privateProof = '/lab-proof/' + proof.slice(-48);
assert.equal((await request(privateProof)).status, 401);
const reviewProof = await request(privateProof, { headers: { cookie: [...admin.cookies.values()].join('; ') } });
assert.equal(reviewProof.status, 200);
assert.deepEqual(Buffer.from(await reviewProof.arrayBuffer()), fixture);
const advance = (id, field, expected, value, status = 200) =>
  admin.call('labOrderChange', { data: { id, field, expected, value }, status });
await advance(reserved.id, 'fulfillment', 'received', 'processing', 409);
await advance(reserved.id, 'paymentStatus', 'review', 'verified');
await advance(reserved.id, 'fulfillment', 'received', 'processing');
await advance(reserved.id, 'fulfillment', 'received', 'ready', 409);
await advance(reserved.id, 'fulfillment', 'processing', 'ready');
await advance(reserved.id, 'fulfillment', 'ready', 'completed');
await advance(first.body.order.id, 'paymentStatus', 'unpaid', 'verified');
const completed = (await customer.call('order', { query: { id: reserved.id } })).body.order;
assert.equal(completed.fulfillment, 'completed');
assert.equal(completed.paymentStatus, 'verified');

const { body: { products } } = await admin.call('labCatalog');
const product = products.find(p => p.id === 'rasa-ayam');
const changes = { id: product.id, available: product.available !== false,
  variants: product.variants || [], revision: product.revision || 0, price: product.price + 123 };
const changed = (await admin.call('labProduct', { data: changes })).body.product;
try {
  const updatedPrice = (await customer.call('quote', { data: { items } })).body.pricing;
  assert.equal(updatedPrice.subtotal, changed.price * 5);
  await customer.call('createOrder', {
    data: { ...cod, key: 'old-price-' + suffix, expectedSubtotal: product.price * 5 }, status: 409
  });
  assert.match(await (await request('/js/data.js')).text(), /BUSIPIT_LAB/);
  const snapshot = (await customer.call('order', { query: { id: reserved.id } })).body.order;
  assert.equal(snapshot.pricing.total, 168000);
} finally {
  await admin.call('labProduct', { data: { ...changes, revision: changed.revision, price: product.price } });
}

const { body: { campaign } } = await admin.call('generateCampaign', {
  data: {
    voucher: { ...voucher, name: 'Hadiah Lab ' + suffix },
    campaign: { name: 'Kampanye Lab ' + suffix, start: voucher.start, end: voucher.end,
      quota: 1, periodMs: 3600000, probability: 1000000, minOrders: 1 },
    key: 'gift-lab-' + suffix
  }
});
const draw = await customer.call('draw', { data: { id: campaign.id } });
assert.ok(draw.body.offer);
const secondDraw = await customer.call('draw', { data: { id: campaign.id } });
assert.equal(secondDraw.body.attempt.id, draw.body.attempt.id);

await admin.call('archive', { data: { id: issued.id } });
const { body: { draft: lastDraft } } = await admin.call('draft', {
  data: { voucher: { ...voucher, name: 'Jatah akhir ' + suffix } }
});
const { body: { issuances: [last] } } = await admin.call('generate', {
  data: { ids: [lastDraft.id], key: 'last-' + suffix }
});
const race = [new Client(),new Client()];
await Promise.all(race.map(c=>c.call('bootstrap')));
const contenders = await Promise.all(race.map(c=>c.call('claim',{data:{id:last.id},status:[200,404]})));
assert.deepEqual(contenders.map(result=>result.status).sort(),[200,404]);
const { body: overview } = await admin.call('admin');
assert.ok(overview.issuances.find(v => v.id === issued.id).archivedAt);
assert.equal(overview.orders.filter(order => order.id === reserved.id).length, 1);
if (verifyWorker) {
  const headers = { cookie: [...admin.cookies.values()].join('; '), origin: base.origin };
  const response = await request('/api/lab/reports', { method:'POST', headers });
  assert.equal(response.status,202);
  const {id} = await response.json();
  let job;
  for (let i=0;i<24;i++) {
    const list = await request('/api/lab/reports', {headers});
    assert.equal(list.status,200);
    job=(await list.json()).find(report=>report.id===id);
    if(job?.status==='done'||job?.status==='failed')break;
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  assert.equal(job?.status,'done','Worker belum menyelesaikan laporan uji.');
  for (const method of ['COD','QRIS']) {
    assert.ok(job.result.some(row=>row.method===method&&row.paid>=1),method+' harus tercatat pada laporan.');
  }
}
await admin.call('logout', { data: {} });
await admin.call('admin', { status: 401 });

if (!onlyInstance) assert.deepEqual(seen, instances);
console.log('PASS halaman, sesi admin, klaim, harga, COD, QRIS, foto, hadiah, dan riwayat:', [...seen].sort().join(', '));
