import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
const env = { ...process.env };
// Optional isolated compatibility libraries for Arch Linux, outside the project.
const privateLibs = join(process.env.HOME || '', '.cache/dimsum-qa/webkit-libs');
if (existsSync(privateLibs)) env.LD_LIBRARY_PATH = [privateLibs, env.LD_LIBRARY_PATH].filter(Boolean).join(':');
const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], { env, stdio: 'inherit' });
child.on('exit', async code => {
  const directory = '.data/audit/history';
  await mkdir(directory, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  try { await copyFile('.data/audit/playwright-results.json', join(directory, timestamp + '.json')); } catch {}
  process.exitCode = code ?? 1;
});
