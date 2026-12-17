-- Upgrade databases created during the first local voucher implementation.
ALTER TABLE voucher_records DROP CONSTRAINT IF EXISTS voucher_records_kind_check;
ALTER TABLE voucher_records ADD CONSTRAINT voucher_records_kind_check CHECK(kind IN ('issuances','claims','orders','campaigns','attempts','drafts','audit','limits','batches','sessions'));
INSERT INTO voucher_schema_migrations(version) VALUES(2) ON CONFLICT DO NOTHING;
