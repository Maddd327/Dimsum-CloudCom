import { createHash } from 'node:crypto';
import sql, { migrations } from './voucher-schema.mjs';
const kinds = ['issuances','claims','orders','campaigns','attempts','drafts','audit','limits','batches','sessions','products'];
export async function createDatabase({connectionString, localPath} = {}) {
  let db, run, close;
  if (connectionString) {
    const { Pool } = await import('pg');
    // pg applies this timeout to both connection setup and waiting for a free pool slot.
    // Give concurrent, idempotent requests time to drain without increasing connections.
    db = new Pool({connectionString, max: 3, connectionTimeoutMillis: 30000, idleTimeoutMillis: 20000});
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(741019)');
      const existing = (await client.query("SELECT to_regclass('voucher_schema_migrations') AS table_name")).rows[0].table_name;
      const version = existing ? Number((await client.query('SELECT max(version) AS version FROM voucher_schema_migrations')).rows[0].version) : 0;
      for (const migration of migrations.slice(version)) await client.query(migration);
      await client.query('COMMIT');
    }
    catch(error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    run = async fn => { const c = await db.connect(); try { await c.query('BEGIN'); const value = await fn(c); await c.query('COMMIT'); return value; } catch(e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } };
    close = () => db.end();
  } else {
    if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) throw Error('DATABASE_URL wajib di Netlify. Penyimpanan lokal tidak boleh digunakan di production.');
    const localModule=new URL('./voucher-local-db.mjs',import.meta.url).href;
    const {openLocalDatabase}=await import(localModule);
    db=await openLocalDatabase(localPath,sql);
    run = fn => db.transaction(fn); close = () => db.close();
  }
  return {close, async products() {
    const { rows } = await db.query("SELECT id,payload FROM voucher_records WHERE kind='products'");
    return Object.fromEntries(rows.map(row => [row.id,row.payload]));
  }, async ping() {
    const encoding = (await db.query('SHOW server_encoding')).rows[0]?.server_encoding;
    if (encoding !== 'UTF8') throw Error('Database lab harus memakai UTF-8.');
    await db.query('SELECT 1 FROM voucher_schema_migrations LIMIT 1');
  }, async transaction(fn, scope) {
    return run(async client => {
      // Global voucher mutations exclude checkout; checkout for different browsers can overlap.
      const scoped = !!connectionString && !!scope;
      await client.query(scoped
        ? 'SELECT id FROM voucher_transaction_guard WHERE id=1 FOR SHARE'
        : 'SELECT id FROM voucher_transaction_guard WHERE id=1 FOR UPDATE');
      let rows;
      if (scoped) {
        const {owner, action, session} = scope;
        const lock = createHash('sha256').update(owner).digest().readBigInt64BE().toString();
        await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [lock]);
        rows = (await client.query(`SELECT kind,id,payload FROM voucher_records WHERE kind IN ('issuances','products')
          UNION ALL
          SELECT kind,id,payload FROM voucher_records WHERE kind IN ('claims','orders') AND payload->>'owner'=$1
          UNION ALL
          SELECT kind,id,payload FROM voucher_records WHERE kind='attempts' AND ($4 OR payload->>'owner'=$1)
          UNION ALL
          SELECT kind,id,payload FROM voucher_records WHERE kind='campaigns' AND $4
          UNION ALL
          SELECT kind,id,payload FROM voucher_records WHERE (kind,id) IN (('limits',$2),('sessions',$3))`, [
          owner, 'api:'+owner, session, action === 'bootstrap'
        ])).rows;
      } else {
        rows = (await client.query('SELECT kind,id,payload FROM voucher_records')).rows;
      }
      const state = Object.fromEntries(kinds.map(k => [k,{}]));
      for (const row of rows) state[row.kind][row.id] = row.payload;
      const previous = structuredClone(state);
      const now = Number((await client.query('SELECT (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now')).rows[0].now);
      const value = await fn(state,now);
      for (const kind of scoped ? ['claims','orders','audit','limits'] : kinds) {
        for (const [id,payload] of Object.entries(state[kind])) if (JSON.stringify(payload)!==JSON.stringify(previous[kind][id])) {
          await client.query('INSERT INTO voucher_records(kind,id,payload) VALUES($1,$2,$3::jsonb) ON CONFLICT(kind,id) DO UPDATE SET payload=EXCLUDED.payload',[kind,id,JSON.stringify(payload)]);
        }
        for (const id of Object.keys(previous[kind])) if (!state[kind][id]) await client.query('DELETE FROM voucher_records WHERE kind=$1 AND id=$2',[kind,id]);
      }
      return value;
    });
  }};
}
let singleton;
export function getDatabase() {
  if (!process.env.DATABASE_URL && !process.env.VOUCHER_LOCAL_DB) throw Error('DATABASE_URL belum dikonfigurasi.');
  return singleton ||= createDatabase({connectionString:process.env.DATABASE_URL, localPath:process.env.VOUCHER_LOCAL_DB}).catch(e => {singleton=null;throw e;});
}
