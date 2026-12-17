CREATE TABLE IF NOT EXISTS busipit_lab_jobs (
  id uuid PRIMARY KEY,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_id uuid,
  result jsonb
);
CREATE INDEX IF NOT EXISTS busipit_lab_jobs_pending
  ON busipit_lab_jobs(created_at) WHERE status IN ('queued','running');
INSERT INTO voucher_schema_migrations(version) VALUES(4) ON CONFLICT DO NOTHING;
