import { mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
const root = new URL('../', import.meta.url);
// Never let an inherited production connection override the isolated local fixture.
let databaseUrl='';
if(process.env.AUDIT_REMOTE_DATABASE==='1'){
  try { if(new URL(process.env.DATABASE_URL).pathname.startsWith('/voucher_qa_')) databaseUrl=process.env.DATABASE_URL; } catch {}
  if(!databaseUrl)throw Error('Remote browser tests require a dedicated voucher_qa_ database.');
}
const directory = await mkdtemp(join(tmpdir(), 'dimsum-audit-server-'));
await cp(new URL('dist/', root), directory, { recursive: true });
await cp(new URL('server.js', root), join(directory, 'server.js'));
await cp(new URL('backend/', root), join(directory, 'backend'), {recursive:true});
await cp(new URL('migrations/', root), join(directory, 'migrations'), {recursive:true});
const {symlink}=await import('node:fs/promises');
const {fileURLToPath}=await import('node:url');
await symlink(fileURLToPath(new URL('node_modules/',root)),join(directory,'node_modules'));
const server = spawn(process.execPath, [join(directory, 'server.js')], {
  env: { ...process.env, DATABASE_URL:databaseUrl, PORT: process.env.AUDIT_PORT || '5527', HOST: '127.0.0.1', PROOF_STORAGE_DIR: join(directory, 'test-proofs'), VOUCHER_LOCAL_DB:join(directory,'test-vouchers'), VOUCHER_SESSION_SECRET:'isolated-e2e-session-key-at-least-32-characters', VOUCHER_ADMIN_EMAIL:'qa@example.test', VOUCHER_ADMIN_PASSWORD_HASH:(await import('../backend/voucher-api.mjs')).passwordHash('isolated-test-password') }, stdio: 'inherit'
});
let closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  server.kill('SIGTERM');
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  process.exit(code);
}
process.on('SIGTERM', () => close());
process.on('SIGINT', () => close());
server.on('exit', code => close(code || 0));
