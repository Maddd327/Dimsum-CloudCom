import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,cp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0]);
const storage=new Map();let fail=false;
const fakeStore={
 async set(id,data,options){if(fail)throw new Error('mock storage unavailable');storage.set(id,{data,metadata:options.metadata});},
 async getWithMetadata(id){if(fail)throw new Error('mock storage unavailable');return storage.get(id)||null;},
 async getMetadata(id){return storage.get(id)||null;},async delete(id){storage.delete(id);},
 async *list(){yield {blobs:[...storage.keys()].map(key=>({key}))};}
};
async function load(file){
 const code=(await readFile(new URL('../netlify/functions/'+file,import.meta.url),'utf8')).replace('import { getStore } from "@netlify/blobs";','const getStore = globalThis.__dimsumQaStore;');
 globalThis.__dimsumQaStore=()=>fakeStore;
 return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
}
const upload=await load('upload-proof.mjs'),view=await load('view-proof.mjs'),cleanup=await load('cleanup-proofs.mjs');
const request=body=>new Request('http://test/api/payment-proofs',{method:'POST',body});

test('Netlify functions: upload, type sniffing, proof read, missing id and expiration',async()=>{
 storage.clear();const response=await upload(request(bytes));assert.equal(response.status,201);assert.equal(response.headers.get('x-content-type-options'),'nosniff');
 const {url}=await response.json();assert.match(url,/^\/proof\/[a-f0-9]{48}$/);const id=url.split('/').at(-1);
 const good=await view(new Request('http://test'+url),{params:{id}});assert.equal(good.status,200);assert.equal(good.headers.get('content-type'),'image/png');assert.deepEqual(new Uint8Array(await good.arrayBuffer()),bytes);
 assert.equal((await upload(request('<svg onload=alert(1)>'))).status,415);
 assert.equal((await upload(new Request('http://test/api/payment-proofs'))).status,405);
 assert.equal((await view(new Request('http://test/proof/x'),{params:{id:'x'}})).status,404);
 assert.equal((await view(new Request('http://test/proof/'+id,{method:'POST'}),{params:{id}})).status,405);
 storage.get(id).metadata.expiresAt=Date.now()-1;assert.equal((await view(new Request('http://test'+url),{params:{id}})).status,404);assert.equal(storage.has(id),false);
});
test('scheduled cleanup only deletes expired or invalid metadata',async()=>{
 storage.clear();storage.set('valid',{metadata:{expiresAt:Date.now()+60000}});storage.set('expired',{metadata:{expiresAt:Date.now()-1}});storage.set('bad',{metadata:{}});
 await cleanup();assert.deepEqual([...storage.keys()],['valid']);
});
test('Netlify rejects oversize streams before reading their entire body',async()=>{
 let reads=0;const stream=new ReadableStream({pull(controller){reads++;if(reads<=10)controller.enqueue(new Uint8Array(1024*1024));else controller.close();}});
 const response=await upload(new Request('http://test/api/payment-proofs',{method:'POST',body:stream,duplex:'half'}));assert.equal(response.status,413);assert.ok(reads<=6,`read ${reads} chunks before rejection`);
});
test('Netlify storage errors return a safe retryable response',async()=>{
 fail=true;try {assert.equal((await upload(request(bytes))).status,503);assert.equal((await view(new Request('http://test/proof/id'),{params:{id:'a'.repeat(48)}})).status,503);}finally{fail=false;}
});
test('local server blocks encoded traversal to files outside public folders',async()=>{
 const root=await mkdtemp(join(tmpdir(),'dimsum-security-test-'));
 await cp(new URL('../server.js',import.meta.url),join(root,'server.js'));
 await cp(new URL('../backend/',import.meta.url),join(root,'backend'),{recursive:true});
 await cp(new URL('../js/',import.meta.url),join(root,'js'),{recursive:true});
 await writeFile(join(root,'private-canary.txt'),'QA-CANARY-NOT-SECRET');
 const child=spawn(process.execPath,[join(root,'server.js')],{env:{...process.env,PORT:'0',HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});
 // With PORT=0, ask the server to report the real allocated port.
 let logs='';let port;child.stdout.on('data',data=>{logs+=data;port=Number(logs.match(/localhost:(\d+)/)?.[1]);});
 try{
  for(let i=0;i<100&&!port;i++)await new Promise(r=>setTimeout(r,20));assert.ok(port,'server should report its actual port');
  const response=await fetch(`http://127.0.0.1:${port}/assets/%2e%2e%2fprivate-canary.txt`);assert.equal(response.status,404);
  assert.equal((await fetch(`http://127.0.0.1:${port}/assets/%ZZ`)).status,400);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(root,{recursive:true,force:true});}
});
