import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
const port = Number(process.env.AUDIT_PORT || 5527);
// Local Node -> remote PostgreSQL has several network round trips per operation.
// Use this profile only with an isolated QA database; keep normal test gates unchanged.
const remoteDatabase = process.env.AUDIT_REMOTE_DATABASE === '1';
if (remoteDatabase) {
  let isolated = false;
  try { isolated = new URL(process.env.DATABASE_URL).pathname.startsWith('/voucher_qa_'); } catch {}
  if (!isolated) throw new Error('Remote browser tests require a dedicated voucher_qa_ database.');
}
const browserProjects = [
  { name: 'chromium', use: { browserName: 'chromium', viewport: { width: 1440, height: 1000 } } },
  { name: 'firefox', use: { browserName: 'firefox', viewport: { width: 1366, height: 900 } } },
  { name: 'webkit', use: { browserName: 'webkit', viewport: { width: 1440, height: 1000 } } },
  { name: 'android-chrome', testIgnore: /responsive\.spec/, use: { ...devices['Pixel 7'] } },
  { name: 'ios-safari', testIgnore: /responsive\.spec/, use: { ...devices['iPhone 13'] } },
  { name: 'ipad-safari', testIgnore: /responsive\.spec/, use: { ...devices['iPad (gen 7)'] } }
];
if (existsSync('/opt/google/chrome/chrome')) browserProjects.push({name:'google-chrome',testIgnore:/responsive\.spec/,use:{browserName:'chromium',launchOptions:{executablePath:'/opt/google/chrome/chrome'},viewport:{width:390,height:844},hasTouch:true}});
const bravePath=['/usr/bin/brave','/opt/brave.com/brave/brave-browser'].find(path=>existsSync(path));
if(bravePath)browserProjects.push({name:'brave',testIgnore:/responsive\.spec/,use:{browserName:'chromium',launchOptions:{executablePath:bravePath},viewport:{width:1440,height:900}}});
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.mjs', fullyParallel: true,
  // Keep local browser audits within a shared laptop's memory budget.
  workers: 1, retries: 0, timeout: remoteDatabase ? 240000 : 45000,
  expect: { timeout: remoteDatabase ? 30000 : 8000 }, outputDir: '.data/audit/playwright-artifacts',
  reporter: [['list'], ['json', { outputFile: '.data/audit/playwright-results.json' }], ['html', { outputFolder: '.data/audit/playwright-report', open: 'never' }]],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure', screenshot: 'only-on-failure', reducedMotion: 'reduce' },
  projects: browserProjects,
  webServer: { command: 'node build.js && node scripts/audit-server.mjs', url: `http://127.0.0.1:${port}`, reuseExistingServer: false, timeout: 30000, gracefulShutdown:{signal:'SIGTERM',timeout:10000}, env: { AUDIT_PORT: String(port) } }
});
