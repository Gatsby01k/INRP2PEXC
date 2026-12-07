-- 0069: a desk's number, and what the growth campaign's pages record (ADR 0052).
--
-- 1. `desk.desk_no`: the number a desk is given the first time it is live — 1, 2, 3 … in the order desks opened to
--    clients — and keeps for good. It stands on the desk's page, and "desk №N is the next one" is what the trader page
--    tells a visitor. The database gives it, once: no login is granted the column, `desk_immutable` refuses a statement
--    that changes it, and the trigger below — which fires after that guard — is the only thing that ever sets it. The
--    desk of a test account or of a trashed account gets none, so the count is of real desks only.
-- 2. `acquisition_event`: two more things a visitor does — a desk name tried on the claim field (`NAME`), a partner's
--    request written out for the founder (`LEAD`) — and two more places it happens: a page of the public site other than
--    the trader page (`SITE`), and the partner page (`PARTNERS`).
--
-- No error code belongs to this migration. 0001–0068 are not edited.


-- 1. A desk's number ---------------------------------------------------------------------------------------------------

ALTER TABLE desk ADD COLUMN desk_no integer UNIQUE CHECK (desk_no >= 1);

-- Triggers on one table fire in the order of their names: `desk_guard`, `desk_immutable`, then this one, then
-- `desk_status`. So a statement that names a number has already been refused when this runs, and a change of status that
-- is not allowed is refused after it — with the number it would have been given.
CREATE FUNCTION inrp2p_number_desk() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Never from the statement: an insert that names a number gets none.
  IF TG_OP = 'INSERT' THEN
    NEW.desk_no := NULL;
  END IF;
  IF NEW.status = 'LIVE' AND NEW.desk_no IS NULL
     AND NOT EXISTS (SELECT 1 FROM trader_profile tp JOIN client c ON c.id = tp.client_id
                      WHERE tp.id = NEW.trader_id AND (c.test_account OR c.status = 'TRASHED')) THEN
    -- One desk at a time, so two desks that go live in the same moment get two numbers and no gap between them.
    PERFORM pg_advisory_xact_lock(hashtext('inrp2p.desk_no'));
    NEW.desk_no := (SELECT coalesce(max(desk_no), 0) + 1 FROM desk);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER desk_number BEFORE INSERT OR UPDATE ON desk
  FOR EACH ROW EXECUTE FUNCTION inrp2p_number_desk();

-- The desks that are live today, in the order they were opened. When a desk first went live was never kept, so a desk
-- that is paused now gets its number when it is live again.
DO $$
DECLARE
  d record;
BEGIN
  FOR d IN SELECT id FROM desk WHERE status = 'LIVE' ORDER BY created_at, id LOOP
    UPDATE desk SET updated_at = updated_at WHERE id = d.id;
  END LOOP;
END
$$;


-- 2. What the campaign's pages record -----------------------------------------------------------------------------------

ALTER TABLE acquisition_event
  DROP CONSTRAINT acquisition_event_kind_check,
  ADD CONSTRAINT acquisition_event_kind_check
    CHECK (kind IN ('VIEW', 'SEGMENT', 'ESTIMATE', 'CTA', 'CONTACT', 'SIGN_IN', 'FAQ', 'ENTRY', 'NAME', 'LEAD')),
  DROP CONSTRAINT acquisition_event_page_check,
  ADD CONSTRAINT acquisition_event_page_check
    CHECK (page IN ('TRADERS', 'BECOME_A_TRADER', 'SITE', 'PARTNERS'));
