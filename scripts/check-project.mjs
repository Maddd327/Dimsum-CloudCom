import { readdir, readFile, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=['server.js','build.js','playwright.config.mjs'];
for(const directory of ['js','scripts','tests','netlify/functions','backend'])for(const name of await readdir(resolve(root,directory)))if(/\.m?js$/.test(name))files.push(directory+'/'+name);
for(const file of files)execFileSync(process.execPath,['--check',resolve(root,file)],{stdio:'pipe'});
const missing=[];
const pages=['index','katalog','cart','pembayaran','contact','riwayat-voucher','voucher-preview','admin-voucher','admin-voucher-preview'];
for(const name of pages) {
 const file=resolve(root,name+'.html'),html=await readFile(file,'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 if(new Set(ids).size!==ids.length)throw Error(name+': duplicate HTML id');
 for(const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
  const link=match[1];if(/^(https?:|data:|mailto:|tel:|#)/.test(link))continue;
  const target=decodeURIComponent(link.split(/[?#]/)[0]);if(!target)continue;
  try{await access(resolve(dirname(file),target));}catch{missing.push(name+': '+target);}
 }
}
const context={window:{}};vm.runInNewContext(await readFile(resolve(root,'js/data.js'),'utf8'),context);
const products=context.window.DIMSUM_DATA.products;
if(new Set(products.map(p=>p.id)).size!==products.length)throw Error('Duplicate product id');
for(const product of products) {
 for(const file of [product.image,product.sourceImage,product.imageSmall].filter(Boolean))try{await access(resolve(root,file));}catch{missing.push(product.id+': '+file);}
 if(product.imageSrcset)for(const file of product.imageSrcset.split(',').map(p=>p.trim().split(' ')[0]))try{await access(resolve(root,file));}catch{missing.push(product.id+': '+file);}
 if(product.price !== null && !Number.isFinite(product.price))throw Error(product.id+': invalid price');
 if(!/^isi \d+$/.test(product.quantity))throw Error(product.id+': invalid contents label');
}
if(missing.length)throw Error('Missing assets: '+missing.join(', '));
console.log(`PASS syntax: ${files.length} JavaScript files; links/assets: ${pages.length} pages and ${products.length} products.`);
console.log('No TypeScript or dedicated lint configuration is used in this project.');
