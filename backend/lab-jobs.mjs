import { randomUUID } from 'node:crypto';
import pg from 'pg';

export function openLabJobs(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 2, connectionTimeoutMillis: 5000 });
  pool.on('error', error => console.error('Koneksi laporan lab:', error.code || error.name));
  return {
    close: () => pool.end(),
    async list() {
      const query = await pool.query('SELECT id,status,created_at,result FROM busipit_lab_jobs ORDER BY created_at DESC LIMIT 20');
      return query.rows;
    },
    async enqueue() {
      const { rows } = await pool.query('INSERT INTO busipit_lab_jobs (id) VALUES($1) RETURNING id,status', [randomUUID()]);
      return rows[0];
    },
    async work() {
      await pool.query(`UPDATE busipit_lab_jobs SET status='failed',lease_until=NULL,lease_id=NULL
        WHERE status='running' AND attempts>=3 AND lease_until<now()`);
      const lease = randomUUID();
      const { rows: [job] } = await pool.query(`WITH next AS (
        SELECT id FROM busipit_lab_jobs WHERE attempts<3 AND
        (status='queued' OR (status='running' AND lease_until<now()))
        ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE busipit_lab_jobs j SET status='running',attempts=attempts+1,
        lease_until=now()+interval '60 seconds',lease_id=$1 FROM next WHERE j.id=next.id RETURNING j.id,j.attempts`, [lease]);
      if (!job) return false;
      try {
        const { rows } = await pool.query(`SELECT payload->>'method' AS method,
          count(*)::int AS orders,
          count(*) FILTER (WHERE payload->>'paymentStatus'='verified')::int AS paid,
          sum((payload->'pricing'->>'total')::bigint) FILTER (WHERE payload->>'paymentStatus'='verified') AS paid_total
          FROM voucher_records WHERE kind='orders' AND payload->>'status'='confirmed'
          AND coalesce(payload->>'fulfillment','received')<>'cancelled' GROUP BY 1 ORDER BY 1`);
        await pool.query(`UPDATE busipit_lab_jobs SET status='done',result=$3,lease_until=NULL,lease_id=NULL
          WHERE id=$1 AND lease_id=$2 AND status='running'`, [job.id,lease,JSON.stringify(rows)]);
      } catch (error) {
        await pool.query(`UPDATE busipit_lab_jobs SET status=$3,lease_until=NULL,lease_id=NULL
          WHERE id=$1 AND lease_id=$2 AND status='running'`, [job.id,lease,job.attempts>=3?'failed':'queued']);
        throw error;
      }
      return true;
    }
  };
}
