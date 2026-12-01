-- 0063: Meeting in the middle (ADR 0033 addendum, 2026-12-01). Two clients waiting on opposite sides whose own prices do
-- not cross can each be offered one deal half way between them: each gives up half the gap, INRP2P's fee split between
-- them as in any meeting. The first to say yes is the taker — its yes stands an hour, as in any meeting — and the other's
-- "Start the deal" is its own yes to that price. Nothing moves either client's own price: what each said yes to is the
-- meeting's, and if the other does not start, both keep looking at their own.
--
-- 1. `peer_match.halfway`: a meeting in the middle. Its rates are each client's middle rate, so they sit past each
--    client's own bound by design — what bounds them is each client's yes (the taker's when the meeting is made, the
--    maker's when it starts) and INRP2P's fee between the two rates, checked as for every meeting.
-- 2. IX148 for such a meeting: the bounds check gives way to the yeses, and two requests meet in the middle at most once —
--    a middle that lapsed is not offered again to the same two, so nobody is walked to the other's price a half at a time.
--
-- 0001–0062 are not edited.


-- 1. The meeting's kind -------------------------------------------------------------------------------------------------

ALTER TABLE peer_match ADD COLUMN halfway boolean NOT NULL DEFAULT false;
CREATE INDEX peer_match_halfway_pair ON peer_match (taker_request_id, maker_request_id) WHERE halfway;


-- 2. IX148 ---------------------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION inrp2p_guard_peer_match() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  t trade_request%ROWTYPE;
  m trade_request%ROWTYPE;
  gap bigint;
  allowed bigint;
  o trader_order%ROWTYPE;
  q quote%ROWTYPE;
BEGIN
  SELECT * INTO t FROM trade_request WHERE id = NEW.taker_request_id;
  SELECT * INTO m FROM trade_request WHERE id = NEW.maker_request_id;
  IF TG_OP = 'INSERT' THEN
    IF t.status <> 'OPEN' OR m.status <> 'OPEN' OR t.desk_id IS NOT NULL OR m.desk_id IS NOT NULL OR m.waiting_until IS NULL
       OR t.client_id <> NEW.taker_client_id OR m.client_id <> NEW.maker_client_id
       OR t.direction <> NEW.direction OR m.direction = NEW.direction OR t.fixed_side <> NEW.fixed_side THEN
      RAISE EXCEPTION 'meeting % joins two open INRP2P requests of two clients, from opposite sides', NEW.ref USING ERRCODE = 'IX148';
    END IF;
    IF (SELECT client_id FROM trader_profile WHERE id = NEW.maker_trader_id AND status = 'PERSONAL') IS DISTINCT FROM NEW.maker_client_id THEN
      RAISE EXCEPTION 'meeting % has its maker''s own personal side as its route', NEW.ref USING ERRCODE = 'IX148';
    END IF;
    -- A meeting in the middle is the first between these two requests, either way round.
    IF NEW.halfway AND EXISTS (
      SELECT 1 FROM peer_match pm
       WHERE pm.halfway
         AND ((pm.taker_request_id = NEW.taker_request_id AND pm.maker_request_id = NEW.maker_request_id)
           OR (pm.taker_request_id = NEW.maker_request_id AND pm.maker_request_id = NEW.taker_request_id))) THEN
      RAISE EXCEPTION 'meeting % meets two requests in the middle a second time', NEW.ref USING ERRCODE = 'IX148';
    END IF;
    -- The bounds: a taker buying pays no more than its own, a maker selling gets no less than its own; and the other way
    -- round. A meeting in the middle is bounded by both clients' yeses instead.
    IF NEW.direction = 'BUY_USDT' THEN
      IF NOT NEW.halfway AND ((t.target_rate_micro IS NOT NULL AND NEW.taker_rate_micro > t.target_rate_micro) OR (m.target_rate_micro IS NOT NULL AND NEW.maker_rate_micro < m.target_rate_micro)) THEN
        RAISE EXCEPTION 'meeting % prices outside a client''s own bound', NEW.ref USING ERRCODE = 'IX148';
      END IF;
      gap := NEW.taker_rate_micro - NEW.maker_rate_micro;
    ELSE
      IF NOT NEW.halfway AND ((t.target_rate_micro IS NOT NULL AND NEW.taker_rate_micro < t.target_rate_micro) OR (m.target_rate_micro IS NOT NULL AND NEW.maker_rate_micro > m.target_rate_micro)) THEN
        RAISE EXCEPTION 'meeting % prices outside a client''s own bound', NEW.ref USING ERRCODE = 'IX148';
      END IF;
      gap := NEW.maker_rate_micro - NEW.taker_rate_micro;
    END IF;
    allowed := (greatest(NEW.taker_rate_micro, NEW.maker_rate_micro) * NEW.fee_bps + 9999) / 10000 + 20000;
    IF gap > allowed OR NEW.fee_bps <> (SELECT fee_bps FROM peer_policy WHERE id = NEW.policy_id) THEN
      RAISE EXCEPTION 'meeting % keeps more than INRP2P''s fee between its two rates', NEW.ref USING ERRCODE = 'IX148';
    END IF;
  ELSIF NEW.status = 'STARTED' AND OLD.status = 'WAITING_MAKER' THEN
    SELECT * INTO o FROM trader_order WHERE id = NEW.order_id;
    SELECT * INTO q FROM quote WHERE id = NEW.quote_id;
    IF o.trader_id <> NEW.maker_trader_id OR o.trade_request_id <> NEW.taker_request_id OR o.trade_id IS DISTINCT FROM NEW.trade_id
       OR q.trade_request_id <> NEW.taker_request_id OR q.status <> 'ACCEPTED' OR q.client_rate_micro <> NEW.taker_rate_micro OR o.rate_micro <> NEW.maker_rate_micro
       OR (SELECT quote_id FROM trade WHERE id = NEW.trade_id) <> NEW.quote_id THEN
      RAISE EXCEPTION 'meeting % starts only as its own order, quote and trade', NEW.ref USING ERRCODE = 'IX148';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
