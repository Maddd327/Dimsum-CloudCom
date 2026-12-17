import {readFile,writeFile,readdir} from 'node:fs/promises';
import vm from 'node:vm';
export async function exportVoucherData(){
 const context={window:{}};vm.runInNewContext(await readFile(new URL('../js/data.js',import.meta.url),'utf8'),context);
 await writeFile(new URL('../backend/catalog.json',import.meta.url),JSON.stringify(context.window.DIMSUM_DATA,null,2)+'\n');
 const migrations=await readdir(new URL('../migrations/',import.meta.url));const sql=[];for(const file of migrations.filter(f=>f.endsWith('.sql')).sort())sql.push(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 await writeFile(new URL('../backend/voucher-schema.mjs',import.meta.url),'// Generated from migrations/*.sql by build.\nexport const migrations = '+JSON.stringify(sql)+';\nexport default migrations.join("\\n");\n');
}
if(process.argv[1]?.endsWith('export-voucher-data.mjs'))await exportVoucherData();
