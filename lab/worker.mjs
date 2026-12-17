import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { getDatabase } from '../backend/voucher-db.mjs';
import { createService } from '../backend/voucher-service.mjs';
import { openLabJobs } from '../backend/lab-jobs.mjs';

const connection = process.env.DATABASE_URL;
if (!connection || new URL(connection).pathname !== '/voucher_qa_busipit') {
  throw Error('Worker hanya dapat berjalan pada database lab voucher_qa_busipit.');
}
const maintenance = process.argv.includes('--maintenance');
const once = process.argv.includes('--once');
const stop = new AbortController();
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => stop.abort());

async function maintain() {
  const directory = process.env.PROOF_STORAGE_DIR;
  if (!directory) throw Error('Folder bukti lab belum disetel.');
  const db = await getDatabase();
  await createService(db).cleanupHistory();
  const cutoff = Date.now() - 30 * 86400000;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (stop.signal.aborted) break;
    if (!entry.isFile() || !/^[a-f0-9]{48}\.(jpg|png|webp)$/.test(entry.name)) continue;
    const file = join(directory, entry.name);
    try { if ((await stat(file)).mtimeMs < cutoff) await unlink(file); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  console.log('Pemeliharaan lab selesai.');
}

const jobs = maintenance ? null : openLabJobs(connection);
try {
  while (!stop.signal.aborted) {
    try {
      const worked = maintenance ? await maintain() : await jobs.work();
      if (once) break;
      if (worked) continue;
      await delay(maintenance ? 3600000 : 1000, undefined, { signal: stop.signal });
    } catch (error) {
      if (stop.signal.aborted) break;
      if (once) throw error;
      console.error('Pekerjaan lab perlu dicoba ulang:', error.code || error.message);
      try { await delay(3000, undefined, { signal: stop.signal }); } catch {}
    }
  }
} finally {
  if (jobs) await jobs.close();
  else await (await getDatabase()).close();
}
