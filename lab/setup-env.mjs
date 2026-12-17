import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { passwordHash } from '../backend/voucher-api.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const password = input.replace(/\r?\n$/, '');
if (password.length < 12 || password.length > 200 || /[\r\n]/.test(password)) {
  throw new Error('Masukkan satu kata sandi lab sepanjang 12–200 karakter melalui stdin.');
}

const env = [
  'BUSIPIT_LAB_DB_PASSWORD=' + randomBytes(24).toString('hex'),
  'BUSIPIT_LAB_SESSION_SECRET=' + randomBytes(32).toString('hex'),
  'BUSIPIT_LAB_ADMIN_EMAIL=admin@busipit-lab.invalid',
  'BUSIPIT_LAB_ADMIN_HASH=' + passwordHash(password),
  'BUSIPIT_LAB_PORT=8080',
  ''
].join('\n');

try {
  await writeFile(new URL('./.env', import.meta.url), env, { flag: 'wx', mode: 0o600 });
  console.log('Konfigurasi lab tersimpan di lab/.env.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error('lab/.env sudah ada. Pertahankan kredensial volume yang sudah dibuat.');
  process.exitCode = 1;
}
