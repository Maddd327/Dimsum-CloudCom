import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';

const base = new URL(process.argv[2] || 'http://127.0.0.1:8080');
const count = Number(process.argv[3] || 2000);
const seconds = Number(process.argv[4] || 600);
const concurrency = Number(process.argv[5] || 40);
const mode = process.argv[6] || 'cod';
assert.equal(base.protocol, 'http:');
assert.equal(base.hostname, '127.0.0.1');
assert.equal(base.pathname, '/');
assert.ok(!base.username && !base.password && !base.search && !base.hash);
assert.ok(Number.isInteger(count) && count > 0 && count <= 10000);
assert.ok(Number.isFinite(seconds) && seconds >= 1);
assert.ok(Number.isInteger(concurrency) && concurrency > 0 && concurrency <= 100);
assert.ok(['cod','mixed'].includes(mode));
const health = await fetch(new URL('/healthz', base), { signal: AbortSignal.timeout(5000), redirect: 'error' });
assert.ok(health.ok && /^app-[ab]$/.test(health.headers.get('x-instance-id') || ''), 'Gateway lab belum siap.');
await health.text();

const run = 'load-' + randomUUID().slice(0, 12);
const start = performance.now();
const durations = [];
const orders = new Set();
const failures = new Map();
const byInstance = {};
const byMethod = { COD:0, QRIS:0 };
const fixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/aUAAAAASUVORK5CYII=', 'base64');
let next = 0;
function record(response) {
  const instance = response.headers.get('x-instance-id') || 'unknown';
  byInstance[instance] = (byInstance[instance] || 0) + 1;
}
async function checkout(index) {
  let cookie;
  async function call(action, data) {
    const response = await fetch(new URL(data ? '/api/vouchers' : '/api/vouchers?action=bootstrap', base), {
      method: data ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { ...(cookie ? { cookie } : {}), ...(data ? { origin: base.origin, 'content-type': 'application/json' } : {}) },
      body: data ? JSON.stringify({ ...data, action }) : undefined
    });
    cookie ||= response.headers.getSetCookie()[0]?.split(';')[0];
    record(response);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(`${action}:${response.status}:${body.code || ''}`);
    return body;
  }
  await call('bootstrap');
  if (!cookie) throw Error('bootstrap:no-cookie');
  const method = mode==='mixed' && index%5===0 ? 'QRIS' : 'COD';
  const { order } = await call('createOrder', {
    key: run + '-' + index, method, items: [{ id: 'rasa-ayam', qty: 1 }],
    customer: { customerName: 'Uji beban ' + run, customerPhone: '08000000000', pickup: 'pickup' }
  });
  const data = { id: order.id };
  if(method==='QRIS'){
    const response = await fetch(new URL('/api/payment-proofs', base), {
      method:'POST', headers:{'content-type':'image/png'}, body:fixture,
      redirect:'error', signal:AbortSignal.timeout(30000)
    });
    record(response);
    if(!response.ok)throw Error('proof:'+response.status);
    const {url}=await response.json();
    if(!/^\/proof\/[a-f0-9]{48}$/.test(url))throw Error('proof:invalid-url');
    data.proof='Bukti pembayaran: '+base.origin+url;
  }
  const confirmed = (await call('confirm', data)).order;
  if (confirmed.status !== 'confirmed' || orders.has(confirmed.id)) throw Error('confirm:invalid-or-duplicate');
  orders.add(confirmed.id);
  byMethod[method]++;
}
async function worker() {
  while (next < count) {
    const index = next++;
    const wait = start + index * seconds * 1000 / count - performance.now();
    if (wait > 0) await pause(wait);
    const began = performance.now();
    try { await checkout(index); durations.push(performance.now() - began); }
    catch (error) { failures.set(error.message, (failures.get(error.message) || 0) + 1); }
  }
}
await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));
durations.sort((a,b)=>a-b);
const p95 = durations.length ? Math.round(durations[Math.ceil(durations.length * 0.95) - 1]) : null;
console.log(JSON.stringify({ run, mode, target:count, secondsPlanned:seconds, secondsActual:+((performance.now()-start)/1000).toFixed(2),
  concurrency, uniqueConfirmed:orders.size, failed:count-orders.size, p95Ms:p95, byInstance, byMethod,
  errors:Object.fromEntries(failures) }, null, 2));
if (orders.size !== count) process.exitCode = 1;
