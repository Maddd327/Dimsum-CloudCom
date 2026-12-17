import {createDatabase} from '../backend/voucher-db.mjs';
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL belum disetel.');
const db=await createDatabase({connectionString:process.env.DATABASE_URL});await db.close();console.log('Struktur database voucher sudah siap.');
