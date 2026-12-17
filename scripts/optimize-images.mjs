import sharp from 'sharp';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const root=fileURLToPath(new URL('../',import.meta.url));
export async function optimizeImages() {
  const context={window:{}};
  vm.runInNewContext(await readFile(resolve(root,'js/data.js'),'utf8'),context);
  const output=resolve(root,'assets/optimized/products');await mkdir(output,{recursive:true});
  const generatorTime=(await stat(fileURLToPath(import.meta.url))).mtimeMs;
  const certificateSource=resolve(root,'assets/optimized/sertifikat-halal-busipit-qr.png');
  const certificateTarget=resolve(root,'assets/optimized/sertifikat-halal-busipit-qr.webp');
  let certificateFresh=false;
  try { certificateFresh=(await stat(certificateTarget)).mtimeMs>=Math.max((await stat(certificateSource)).mtimeMs,generatorTime); } catch {}
  if(!certificateFresh)await sharp(certificateSource).webp({lossless:true,effort:6}).toFile(certificateTarget);
  const results=[];
  for(const product of context.window.DIMSUM_DATA.products) {
    const source=product.sourceImage || product.image;
    if(source.endsWith('.svg'))continue;
    const original=resolve(root,source),originalStat=await stat(original);
    const files=[];
    for(const width of [96,400,800]) {
      const target=resolve(output,`${product.id}-${width}.webp`);
      let fresh=false;try {fresh=(await stat(target)).mtimeMs>=Math.max(originalStat.mtimeMs,generatorTime);}catch{}
      if(!fresh)await sharp(original).rotate().resize({width}).webp({quality:88,effort:5}).toFile(target);
      files.push({width,bytes:(await stat(target)).size,path:target.slice(root.length)});
    }
    results.push({id:product.id,original:source,originalBytes:originalStat.size,files});
  }
  await mkdir(resolve(root,'.data/audit'),{recursive:true});
  await writeFile(resolve(root,'.data/audit/image-optimization.json'),JSON.stringify(results,null,2));
  return results;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await optimizeImages();console.log(`Foto ${result.length} produk tersedia dalam WebP 96, 400, dan 800 piksel. Foto asli tetap disimpan.`);
}
