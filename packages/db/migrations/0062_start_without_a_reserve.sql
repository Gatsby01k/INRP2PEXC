-- 0062: a trader may start without a Security Reserve (ADR 0040).
--
-- Every deal is P2P (ADR 0027): its USDT waits in the deal's own escrow before a rupee moves, so what a deal can lose is
-- not its size. Since ADR 0033 a client already meets another client with no reserve at all, inside limits that grow
-- with its completed deals. This migration lets the trader programme say the same for a trader — and says nothing
-- itself: every figure below is zero or absent until a person sets it on Traders → Programme.
--
-- 1. A level of the risk policy may carry a limit of its own — `baseDeal` USDT for one deal, `baseOpen` for all open
--    together — that needs no reserve; the reserve multiplies on top (`limit = base + reserve × multiple`). Absent or
--    zero is the policy as it was. The policy in force is not touched.
-- 2. The programme's reserve, and a trader's, may be zero — "none to start" — but only while the policy's first level
--    has such a limit: a trader with no reserve and no limit could never deal. IX138 keeps the rule for approvals,
--    whoever makes them; a table check keeps it for the programme.
--
-- No row changes: the programme keeps its reserve, every trader its requirement, the policy its levels.
-- 0001–0061 are not edited.


-- 1. A level's own limit -------------------------------------------------------------------------------------------------

-- A level's own limit as written: absent, or whole USDT up to a million.
CREATE FUNCTION inrp2p_base_usdt(v text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN v IS NULL THEN true WHEN v ~ '^[0-9]{1,7}$' THEN v::integer BETWEEN 0 AND 1000000 ELSE false END
$$;

-- The figure itself: absent is none.
CREATE FUNCTION inrp2p_base_of(t jsonb, key text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce((t->>key)::integer, 0)
$$;

-- One level: whole numbers in range, open deals never below a single deal — in the multiples and in the level's own limit.
CREATE OR REPLACE FUNCTION inrp2p_valid_risk_tier(t jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(t) = 'object'
                AND inrp2p_minutes_between(t->>'minDeals', 0, 100000) AND inrp2p_minutes_between(t->>'minDays', 0, 3650)
                AND inrp2p_minutes_between(t->>'dealX', 1, 100) AND inrp2p_minutes_between(t->>'openX', 1, 500)
                AND coalesce(jsonb_typeof(t->'baseDeal'), 'number') = 'number' AND coalesce(jsonb_typeof(t->'baseOpen'), 'number') = 'number'
                AND inrp2p_base_usdt(t->>'baseDeal') AND inrp2p_base_usdt(t->>'baseOpen')
              THEN (t->>'openX')::integer >= (t->>'dealX')::integer
               AND inrp2p_base_of(t, 'baseOpen') >= inrp2p_base_of(t, 'baseDeal')
              ELSE false END
$$;

-- Three levels, the first open to everyone, each asking at least as much as the one before and allowing at least as much.
CREATE OR REPLACE FUNCTION inrp2p_valid_trader_risk_policy(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(p) = 'object' AND inrp2p_minutes_between(p->>'cleanDays', 0, 365) AND jsonb_typeof(p->'tiers') = 'array'
              THEN CASE WHEN jsonb_array_length(p->'tiers') = 3
                          AND inrp2p_valid_risk_tier(p->'tiers'->0) AND inrp2p_valid_risk_tier(p->'tiers'->1) AND inrp2p_valid_risk_tier(p->'tiers'->2)
                        THEN (p->'tiers'->0->>'minDeals')::integer = 0 AND (p->'tiers'->0->>'minDays')::integer = 0
                         AND (p->'tiers'->1->>'minDeals')::integer >= (p->'tiers'->0->>'minDeals')::integer
                         AND (p->'tiers'->2->>'minDeals')::integer >= (p->'tiers'->1->>'minDeals')::integer
                         AND (p->'tiers'->1->>'minDays')::integer >= (p->'tiers'->0->>'minDays')::integer
                         AND (p->'tiers'->2->>'minDays')::integer >= (p->'tiers'->1->>'minDays')::integer
                         AND (p->'tiers'->1->>'dealX')::integer >= (p->'tiers'->0->>'dealX')::integer
                         AND (p->'tiers'->2->>'dealX')::integer >= (p->'tiers'->1->>'dealX')::integer
                         AND (p->'tiers'->1->>'openX')::integer >= (p->'tiers'->0->>'openX')::integer
                         AND (p->'tiers'->2->>'openX')::integer >= (p->'tiers'->1->>'openX')::integer
                         AND inrp2p_base_of(p->'tiers'->1, 'baseDeal') >= inrp2p_base_of(p->'tiers'->0, 'baseDeal')
                         AND inrp2p_base_of(p->'tiers'->2, 'baseDeal') >= inrp2p_base_of(p->'tiers'->1, 'baseDeal')
                         AND inrp2p_base_of(p->'tiers'->1, 'baseOpen') >= inrp2p_base_of(p->'tiers'->0, 'baseOpen')
                         AND inrp2p_base_of(p->'tiers'->2, 'baseOpen') >= inrp2p_base_of(p->'tiers'->1, 'baseOpen')
                        ELSE false END
              ELSE false END
$$;

-- Whether a policy lets a trader deal before any reserve: its first level has a limit of its own.
CREATE FUNCTION inrp2p_starts_without_reserve(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT p IS NOT NULL AND inrp2p_base_of(p->'tiers'->0, 'baseDeal') > 0
$$;


-- 2. A reserve of zero: none to start ------------------------------------------------------------------------------------

ALTER TABLE trader_program DROP CONSTRAINT trader_program_default_required_reserve_minor_check;
ALTER TABLE trader_program ADD CONSTRAINT trader_program_default_required_reserve_minor_check CHECK (default_required_reserve_minor >= 0);
-- The programme asks for no reserve only while its first level lets a trader deal without one.
ALTER TABLE trader_program ADD CONSTRAINT trader_program_start_without_reserve
  CHECK (default_required_reserve_minor IS DISTINCT FROM 0 OR inrp2p_starts_without_reserve(risk_policy));

ALTER TABLE trader_profile DROP CONSTRAINT trader_profile_required_reserve_minor_check;
ALTER TABLE trader_profile ADD CONSTRAINT trader_profile_required_reserve_minor_check CHECK (required_reserve_minor >= 0);

-- IX138, as it was, with "set" now including zero where the programme lets a trader start without a reserve.
CREATE OR REPLACE FUNCTION inrp2p_guard_trader_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'APPROVED' AND OLD.status = 'UNDER_REVIEW' THEN
    IF NOT EXISTS (SELECT 1 FROM bank_account b WHERE b.id = NEW.bank_account_id AND b.status = 'ACTIVE')
       OR NOT EXISTS (SELECT 1 FROM crypto_wallet w WHERE w.id = NEW.wallet_id AND w.status = 'ACTIVE' AND w.purpose = 'BOTH') THEN
      RAISE EXCEPTION 'trader % is approved only with its bank account and wallet verified', NEW.ref USING ERRCODE = 'IX138';
    END IF;
    IF NEW.required_reserve_minor IS NULL OR NEW.required_reserve_minor < 0 OR NEW.approved_at IS NULL THEN
      RAISE EXCEPTION 'trader % is approved only with its Security Reserve set', NEW.ref USING ERRCODE = 'IX138';
    END IF;
    IF NEW.required_reserve_minor = 0 AND NOT (SELECT inrp2p_starts_without_reserve(risk_policy) FROM trader_program WHERE id = 1) THEN
      RAISE EXCEPTION 'trader % is approved without a Security Reserve only while the programme lets a trader start without one', NEW.ref USING ERRCODE = 'IX138';
    END IF;
  END IF;
  RETURN NEW;
END
$$;


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT EXECUTE ON FUNCTION inrp2p_base_usdt(text), inrp2p_base_of(jsonb, text), inrp2p_starts_without_reserve(jsonb) TO inrp2p_app, inrp2p_readonly;
