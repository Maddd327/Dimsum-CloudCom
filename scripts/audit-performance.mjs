import {spawn,execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
execFileSync(process.execPath,['build.js'],{stdio:'inherit'});
const port=Number(process.env.AUDIT_PORT || 5531);
const server=spawn(process.execPath,['scripts/audit-server.mjs'],{env:{...process.env,AUDIT_PORT:String(port)},stdio:['ignore','pipe','inherit']});
const chromePath=process.env.CHROME_PATH || ['/usr/bin/brave','/opt/google/chrome/chrome',chromium.executablePath()].find(existsSync);
const directory='.data/audit/after';await mkdir(directory,{recursive:true});
const ready=new Promise((resolve,reject)=>{server.stdout.on('data',data=>{if(String(data).includes('Dimsum Busipit tersedia'))resolve();});server.once('error',reject);server.once('exit',code=>reject(Error('Audit server exited: '+code)));});
const run=args=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,args,{env:{...process.env,CHROME_PATH:chromePath},stdio:'inherit'});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Lighthouse exited: '+code)));});
const metrics=r=>({scores:Object.fromEntries(Object.entries(r.categories).map(([key,value])=>[key,Math.round(value.score*100)])),lcpMs:r.audits['largest-contentful-paint'].numericValue,cls:r.audits['cumulative-layout-shift'].numericValue,tbtMs:r.audits['total-blocking-time'].numericValue,payloadBytes:r.audits['total-byte-weight'].numericValue});
try{
 await ready;const summary={note:'Local mobile lab run; Lighthouse default simulated mobile throttling. INP field data and real phones are not measured.',pages:{}};
 for(const [name,file] of [['home','index'],['catalog','katalog']]){
  const output=directory+'/'+name+'-lighthouse.json';
  await run(['node_modules/lighthouse/cli/index.js',`http://127.0.0.1:${port}/${file}.html`,"--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage",'--only-categories=performance,accessibility,best-practices,seo','--output=json','--output-path='+output,'--quiet']);
  const after=metrics(JSON.parse(await readFile(output,'utf8')));let before=null;
  try{before=metrics(JSON.parse(await readFile('.data/audit/before/'+name+'-lighthouse.json','utf8')));}catch{}
  summary.pages[name]={before,after};console.log(name+': '+JSON.stringify(after));
 }
 await writeFile('.data/audit/performance-summary.json',JSON.stringify(summary,null,2));
}finally{server.kill('SIGTERM');}
