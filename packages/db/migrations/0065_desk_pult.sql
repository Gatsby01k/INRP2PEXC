-- 0065 The owner's Pult on the desk home (docs/adr/0045-desk-pult.md): what waits for the owner, how the system is, how
-- far the real business has come, and what is being built — read from live state, not from a list someone keeps.
--
-- 1. `client.test_account`: an account made to try the exchange — the owner's own traders and clients, or anyone's the
--    desk marks so. Its traders, requests and deals stay out of the Pult's real-business figures. Nothing else treats it
--    differently: it trades, settles and is paid like any client. Only `client.set_test_account` (`client:manage`)
--    changes it, with a reason and an audit event.
-- 2. `github_pulse`: what GitHub says about the repository — a release waiting for the owner's Approve, the pull
--    requests and their checks, the head of main — as a workflow of this repository on main last sent it. The desk
--    takes it only with GitHub's own signed OIDC token for that workflow, so no secret is shared. One row: the newest.
--
-- No error code belongs to this migration. 0001–0064 are not edited.


-- 1. Test accounts -------------------------------------------------------------------------------------------------------

ALTER TABLE client ADD COLUMN test_account boolean NOT NULL DEFAULT false;

DROP TRIGGER client_identity ON client;
CREATE TRIGGER client_identity BEFORE UPDATE ON client
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_immutable_columns('legal_name', 'display_name', 'status', 'typical_direction', 'typical_size_usdt_minor', 'pricing_notes', 'kyc_status', 'screening_status', 'compliance_notes', 'updated_at', 'version', 'exchange_access', 'test_account');

GRANT UPDATE (test_account) ON client TO inrp2p_app;


-- 2. GitHub's pulse ------------------------------------------------------------------------------------------------------

CREATE TABLE github_pulse (
  id           smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  -- What the workflow read, in the shape `packages/desk/src/github-pulse.ts` checks before it is stored. Public facts of
  -- a public repository only: titles, numbers, states and links — no figure of the business.
  snapshot     jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object' AND octet_length(snapshot::text) <= 65536),
  -- When the workflow read GitHub: an older reading never replaces a newer one, whichever arrives last.
  generated_at timestamptz NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT statement_timestamp(),
  -- The workflow that sent it and its run, as GitHub signed them (`owner/repo/.github/workflows/x.yml@refs/heads/main`).
  workflow     text NOT NULL CHECK (length(workflow) BETWEEN 1 AND 300),
  run_id       bigint NOT NULL CHECK (run_id > 0)
);

GRANT SELECT, INSERT, UPDATE ON github_pulse TO inrp2p_app;
GRANT SELECT ON github_pulse TO inrp2p_readonly;
