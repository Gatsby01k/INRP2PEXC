-- 0070 Bhai ka Bazaar: the minute of the deal, twice a day (2026-12-14, ADR 0054).
--
-- 1. `peer_policy.bazaar`: whether Bazaar runs — sessions at 13:00 and 22:00 IST, an hour each. Off until the owner
--    switches it on, beside "Clients meet clients", which it needs.
-- 2. `trade_request.bazaar_seat_by`, `bazaar_seat_at`: a seat — a decider's yes, given in advance, to one deal in a
--    session while the request lives, at that session's rate and never past the request's own bound, which a seated
--    request always has.
-- 3. `peer_match.bazaar_at`: the session a meeting was made in. IX152: a Bazaar meeting joins a seated buyer (its taker)
--    and a seated seller (its maker) inside its session's hour; the taker's yes is the buyer's seat and the start the
--    seller's — the people who took them.
-- 4. `bazaar_session`: each session's record — when its notes went out, when it closed, what it dealt.
-- 5. The inbox says: an invitation to the next session, a session about to open, a seat kept for the next one.
--
-- Error code IX152 belongs to this migration. 0001–0069 are not edited.


-- 1. Whether Bazaar runs ------------------------------------------------------------------------------------------------

ALTER TABLE peer_policy ADD COLUMN bazaar boolean NOT NULL DEFAULT false;
ALTER TABLE peer_policy ADD CONSTRAINT peer_policy_bazaar_needs_book CHECK (enabled OR NOT bazaar);


-- 2. The seat -----------------------------------------------------------------------------------------------------------

ALTER TABLE trade_request
  ADD COLUMN bazaar_seat_by uuid REFERENCES auth_user (id),
  ADD COLUMN bazaar_seat_at timestamptz,
  ADD CONSTRAINT trade_request_bazaar_seat CHECK ((bazaar_seat_by IS NULL) = (bazaar_seat_at IS NULL)),
  -- A seat is a yes to the session's rate within the request's own bound: there is always one, and only on the exchange.
  ADD CONSTRAINT trade_request_bazaar_seat_shape CHECK (bazaar_seat_at IS NULL OR (target_rate_micro IS NOT NULL AND desk_id IS NULL));
CREATE INDEX trade_request_bazaar_seats ON trade_request (bazaar_seat_at, id) WHERE bazaar_seat_at IS NOT NULL AND status = 'OPEN';

DROP TRIGGER trade_request_immutable ON trade_request;
CREATE TRIGGER trade_request_immutable BEFORE UPDATE ON trade_request
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_immutable_columns(
    'status', 'status_reason', 'assigned_dealer_id', 'last_activity_at', 'closed_at', 'version', 'no_price_reason', 'waiting_since', 'waiting_until',
    'wait_hours', 'peer_paused_at', 'held_lapses', 'peer_told_at', 'peer_told_rate_micro', 'target_rate_micro', 'bazaar_seat_by', 'bazaar_seat_at');


-- 3. A meeting made in a session -----------------------------------------------------------------------------------------

ALTER TABLE peer_match ADD COLUMN bazaar_at timestamptz;
-- A session opens at 13:00 or 22:00 IST — 07:30 or 16:30 UTC — on the minute; a meeting in the middle is never one.
ALTER TABLE peer_match ADD CONSTRAINT peer_match_bazaar_shape CHECK (
  bazaar_at IS NULL OR (NOT halfway AND (bazaar_at AT TIME ZONE 'UTC')::time IN ('07:30:00', '16:30:00')));
CREATE INDEX peer_match_bazaar ON peer_match (bazaar_at, status) WHERE bazaar_at IS NOT NULL;

-- IX152 (FI-123): a Bazaar meeting joins two seated requests inside its session's hour — the buyer the taker, the seller
-- the maker — its taker's yes is the buyer's seat, its start the seller's, each by the user who took it. The bounds and
-- the fee are IX148's, as for every meeting; the standing acceptance of its quote is IX148's too.
CREATE FUNCTION inrp2p_guard_bazaar_match() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t trade_request%ROWTYPE;
  m trade_request%ROWTYPE;
BEGIN
  IF NEW.bazaar_at IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO t FROM trade_request WHERE id = NEW.taker_request_id;
  SELECT * INTO m FROM trade_request WHERE id = NEW.maker_request_id;
  IF TG_OP = 'INSERT' THEN
    IF NEW.direction <> 'BUY_USDT' THEN
      RAISE EXCEPTION 'Bazaar meeting % has the buyer as its taker', NEW.ref USING ERRCODE = 'IX152';
    END IF;
    IF inrp2p_now() < NEW.bazaar_at OR inrp2p_now() >= NEW.bazaar_at + interval '60 minutes' THEN
      RAISE EXCEPTION 'Bazaar meeting % is made inside its session''s hour', NEW.ref USING ERRCODE = 'IX152';
    END IF;
    IF t.bazaar_seat_by IS NULL OR m.bazaar_seat_by IS NULL OR NEW.taker_yes_by <> t.bazaar_seat_by THEN
      RAISE EXCEPTION 'Bazaar meeting % joins two seated requests, its taker''s yes the taker''s seat', NEW.ref USING ERRCODE = 'IX152';
    END IF;
    IF NEW.maker_yes_by IS NOT NULL AND NEW.maker_yes_by <> m.bazaar_seat_by THEN
      RAISE EXCEPTION 'Bazaar meeting % starts on its maker''s seat', NEW.ref USING ERRCODE = 'IX152';
    END IF;
    RETURN NEW;
  END IF;
  -- The start is the seller's seat: the user who took it, whenever it is written.
  IF NEW.maker_yes_by IS NOT NULL AND NEW.maker_yes_by IS DISTINCT FROM OLD.maker_yes_by THEN
    IF m.bazaar_seat_by IS NULL OR NEW.maker_yes_by <> m.bazaar_seat_by THEN
      RAISE EXCEPTION 'Bazaar meeting % starts on its maker''s seat', NEW.ref USING ERRCODE = 'IX152';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER peer_match_bazaar_guard BEFORE INSERT OR UPDATE ON peer_match
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_bazaar_match();


-- 4. A session's record --------------------------------------------------------------------------------------------------

CREATE TABLE bazaar_session (
  opens_at     timestamptz PRIMARY KEY CHECK ((opens_at AT TIME ZONE 'UTC')::time IN ('07:30:00', '16:30:00')),
  -- When its invitations and its reminder went out, and when it closed: each once.
  invited_at   timestamptz,
  reminded_at  timestamptz,
  closed_at    timestamptz,
  -- What it did, written when it closed.
  seats        integer CHECK (seats >= 0),
  deals        integer CHECK (deals >= 0),
  usdt_minor   bigint CHECK (usdt_minor >= 0),
  created_at   timestamptz NOT NULL DEFAULT inrp2p_now(),
  CHECK ((closed_at IS NULL) = (deals IS NULL) AND (deals IS NULL) = (seats IS NULL) AND (seats IS NULL) = (usdt_minor IS NULL))
);
CREATE TRIGGER bazaar_session_no_delete BEFORE DELETE OR TRUNCATE ON bazaar_session
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- 5. What the inbox says -----------------------------------------------------------------------------------------------

DO $$
DECLARE
  def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
   WHERE conrelid = 'client_notification'::regclass AND conname = 'client_notification_kind_check';
  IF def IS NULL OR position('''REQUEST_CONTINUES''' in def) = 0 THEN
    RAISE EXCEPTION 'client_notification_kind_check is not the list of kinds this migration extends';
  END IF;
  ALTER TABLE client_notification DROP CONSTRAINT client_notification_kind_check;
  EXECUTE 'ALTER TABLE client_notification ADD CONSTRAINT client_notification_kind_check '
    || replace(def, '''REQUEST_CONTINUES''::text', '''REQUEST_CONTINUES''::text, ''BAZAAR_INVITE''::text, ''BAZAAR_SOON''::text, ''BAZAAR_CARRIED''::text');
  IF position('BAZAAR_CARRIED' in (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid = 'client_notification'::regclass AND conname = 'client_notification_kind_check')) = 0 THEN
    RAISE EXCEPTION 'client_notification_kind_check was not extended';
  END IF;
END
$$;


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT UPDATE (bazaar_seat_by, bazaar_seat_at) ON trade_request TO inrp2p_app;
GRANT SELECT (bazaar_seat_by, bazaar_seat_at) ON trade_request TO inrp2p_readonly;
GRANT SELECT, INSERT ON bazaar_session TO inrp2p_app;
GRANT UPDATE (invited_at, reminded_at, closed_at, seats, deals, usdt_minor) ON bazaar_session TO inrp2p_app;
GRANT SELECT ON bazaar_session TO inrp2p_readonly;
