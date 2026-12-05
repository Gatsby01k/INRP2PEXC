-- 0066 The desk's trash (docs/adr/0046-desk-trash.md): an account the desk no longer wants on its lists — the owner's own
-- test accounts first — goes to the trash instead of being deleted, and can come back.
--
-- 1. `client.status` gains TRASHED. A client in the trash is not ACTIVE, so every gate that already refuses a suspended
--    client refuses it too: its people cannot use the workspace, ask for a price, accept one or act for its trader. The
--    desk leaves it out of its lists, its search and the Pult's figures; its history (deals, money, audit) stays as it is.
--    It comes back only to the status it had (`status_before_trash`).
-- 2. Who moved it, when and why: `trashed_at`, `trashed_by`, `trash_reason`, all four set together and only while it is
--    in the trash. `client.trash` and `client.restore` (`client:trash`, ⧗) are the only writers, each with an audit event.
--
-- No error code belongs to this migration. 0001–0065 are not edited.

ALTER TABLE client DROP CONSTRAINT client_status_check;
ALTER TABLE client ADD CONSTRAINT client_status_check CHECK (status IN ('ACTIVE', 'SUSPENDED', 'TRASHED'));

ALTER TABLE client ADD COLUMN trashed_at timestamptz;
ALTER TABLE client ADD COLUMN trashed_by text CHECK (length(trashed_by) BETWEEN 1 AND 200);
ALTER TABLE client ADD COLUMN trash_reason text CHECK (length(trash_reason) BETWEEN 3 AND 500);
ALTER TABLE client ADD COLUMN status_before_trash text CHECK (status_before_trash IN ('ACTIVE', 'SUSPENDED'));
ALTER TABLE client ADD CONSTRAINT client_trash_shape CHECK (
  (status = 'TRASHED') = (trashed_at IS NOT NULL)
  AND (trashed_at IS NULL) = (trashed_by IS NULL)
  AND (trashed_at IS NULL) = (trash_reason IS NULL)
  AND (trashed_at IS NULL) = (status_before_trash IS NULL));

DROP TRIGGER client_status ON client;
CREATE TRIGGER client_status BEFORE UPDATE ON client
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_status_transition('status', 'ACTIVE>SUSPENDED,SUSPENDED>ACTIVE,ACTIVE>TRASHED,SUSPENDED>TRASHED,TRASHED>ACTIVE,TRASHED>SUSPENDED');

DROP TRIGGER client_identity ON client;
CREATE TRIGGER client_identity BEFORE UPDATE ON client
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_immutable_columns('legal_name', 'display_name', 'status', 'typical_direction', 'typical_size_usdt_minor', 'pricing_notes', 'kyc_status', 'screening_status', 'compliance_notes', 'updated_at', 'version', 'exchange_access', 'test_account', 'trashed_at', 'trashed_by', 'trash_reason', 'status_before_trash');

GRANT UPDATE (trashed_at, trashed_by, trash_reason, status_before_trash) ON client TO inrp2p_app;
