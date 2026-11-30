-- 0059 A deal carries its own path (2026-11-30, ADR 0038): GasFree deal accounts are used again, a deal's network is its
-- payout — and an account's activation only the first time it is used — and INRP2P sweeps its own fees at its own cost.
--
-- 1. `network_fee_policy.usdt_path`: what a new deal priced in USDT carries. `SWEPT` (as since 0041): activation, payout
--    and the sweep of INRP2P's fee, on an account used once. `POOLED`: its payout, and the activation of an account nobody
--    used yet. The migration leaves `SWEPT`: production prices and issues exactly as at 58 until a person switches.
-- 2. `deposit_address.gasfree_controller`: the GasFree controller an account was issued on. An account issued from this
--    migration on may return to the pool; one issued before it (no controller recorded) is retired as before.
-- 3. A GasFree deal account returns to the pool only activated, with nothing at it but INRP2P's own earnings, no transfer
--    of it under way and no case open on money sent to it — checked when it becomes AVAILABLE and again when it is
--    assigned (IX149).
-- 4. `quote_network_fee.usdt_path`: the path a quote froze — `SWEPT`, `FRESH` (activation + payout) or `WARM` (payout).
--    A trade priced on a warm account is opened only on one, and one priced with an activation only on an account that
--    still needs it (IX150).
-- 5. The network of a fee sweep is INRP2P's own: earmarked from the margins of the trades it sweeps, each within what
--    that trade earned there (IX130), instead of from one trade's allowance.
-- 6. `peer_match.usdt_path`: the path a meeting of two clients (ADR 0033) was priced on when its taker said yes. Its
--    start keeps it, and a meeting priced on a warm account counts on one until then.
-- 7. `trade_request.continues_request_id`: what a meeting did not take of a request keeps looking as a request of its
--    own — the same client, terms, place in line and end — that names the one it continues. Its client is told
--    (`REQUEST_CONTINUES`).
--
-- Error codes IX149–IX150 belong to this migration. 0001–0058 are not edited.


-- 1. The policy ---------------------------------------------------------------------------------------------------------

ALTER TABLE network_fee_policy
  ADD COLUMN usdt_path text NOT NULL DEFAULT 'SWEPT' CHECK (usdt_path IN ('SWEPT', 'POOLED')),
  -- How long a GasFree deal account rests after its deal before another may use it (an hour to thirty days).
  ADD COLUMN pool_cooldown_seconds integer NOT NULL DEFAULT 604800 CHECK (pool_cooldown_seconds BETWEEN 3600 AND 2592000);


-- 2. Deal accounts that return to the pool --------------------------------------------------------------------------------

ALTER TABLE deposit_address
  ADD COLUMN gasfree_controller text CHECK (gasfree_controller IS NULL OR owner_address IS NOT NULL);
CREATE TRIGGER deposit_address_controller_immutable BEFORE UPDATE OF gasfree_controller ON deposit_address
  FOR EACH ROW EXECUTE FUNCTION inrp2p_reject_mutation();

-- 0011: "derived addresses are born assigned and never return to the pool". A GasFree account with its controller on
-- record may; every other derived address still never does.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'deposit_address'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%POOL%AVAILABLE%' AND pg_get_constraintdef(oid) NOT LIKE '%ASSIGNED%'
  LOOP
    EXECUTE format('ALTER TABLE deposit_address DROP CONSTRAINT %I', c.conname);
  END LOOP;
END
$$;
ALTER TABLE deposit_address
  ADD CONSTRAINT deposit_address_pool_shape CHECK (source = 'POOL' OR status <> 'AVAILABLE' OR gasfree_controller IS NOT NULL);
CREATE INDEX deposit_address_warm_idx ON deposit_address (gasfree_controller, updated_at, id) WHERE status = 'AVAILABLE' AND gasfree_controller IS NOT NULL;

-- Whether a GasFree account is activated: a permit of it executed (the controller charges the activation with the first).
CREATE FUNCTION inrp2p_gasfree_active(p_address text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM gasfree_permit p WHERE p.gasfree_address = p_address AND p.status = 'CONFIRMED')
$$;

-- What is at a deal address beyond INRP2P's own earnings there: a trade's money still to be paid on, returned or refunded.
CREATE FUNCTION inrp2p_address_foreign(p_address text) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT inrp2p_address_earmarked(p_address)
         - coalesce((SELECT sum(inrp2p_trade_sweepable(x.trade_id, x.location))
                       FROM (SELECT DISTINCT s.trade_id, s.location FROM funding_source s
                              WHERE s.asset = 'USDT' AND s.location = 'TRON:' || p_address) x), 0)
$$;

-- IX149 (ADR 0038 §2.1): a deal account another deal may use — a GasFree account issued with its controller on record,
-- activated, holding nothing but what INRP2P earned there, with no earmark and no transfer of it under way, and no case
-- open on money that was sent to it.
CREATE FUNCTION inrp2p_address_poolable(p_address text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM deposit_address d
                  WHERE d.network = 'TRON' AND d.address = p_address AND d.source = 'DERIVED' AND d.gasfree_controller IS NOT NULL)
     AND inrp2p_gasfree_active(p_address)
     AND inrp2p_address_foreign(p_address) = 0
     AND NOT EXISTS (SELECT 1 FROM funding_allocation f WHERE f.location = 'TRON:' || p_address AND f.status = 'ACTIVE')
     AND NOT EXISTS (SELECT 1 FROM chain_send s WHERE s.from_address = p_address AND s.status NOT IN ('CONFIRMED', 'CANCELLED'))
     AND NOT EXISTS (SELECT 1 FROM exception_case c JOIN crypto_transfer x ON x.id = c.subject_id
                      WHERE c.subject_type = 'CRYPTO_TRANSFER' AND c.status IN ('OPEN', 'IN_PROGRESS')
                        AND x.network = 'TRON' AND x.to_address = p_address)
$$;

CREATE OR REPLACE FUNCTION inrp2p_guard_address_reuse() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source = 'POOL' THEN
    IF OLD.status = 'COOLDOWN' AND NEW.status = 'AVAILABLE' AND inrp2p_address_earmarked(NEW.address) > 0 THEN
      RAISE EXCEPTION 'deposit address % still holds earmarked funds; it does not return to the pool', NEW.address USING ERRCODE = 'IX088';
    END IF;
  ELSIF (OLD.status = 'COOLDOWN' AND NEW.status = 'AVAILABLE') OR (OLD.status = 'AVAILABLE' AND NEW.status = 'ASSIGNED') THEN
    IF NOT inrp2p_address_poolable(NEW.address) THEN
      RAISE EXCEPTION 'deal account % is not one another deal may use: it must be an activated GasFree account holding only INRP2P''s earnings, with no transfer under way and no case open', NEW.address
        USING ERRCODE = 'IX149';
    END IF;
  END IF;
  RETURN NEW;
END
$$;


-- 3. The path a quote freezes ---------------------------------------------------------------------------------------------

-- NULL on USDT terms is `SWEPT`: every quote priced before this migration.
ALTER TABLE quote_network_fee
  ADD COLUMN usdt_path text CHECK (usdt_path IN ('SWEPT', 'FRESH', 'WARM')),
  ADD CONSTRAINT quote_network_fee_usdt_path_unit CHECK (usdt_path IS NULL OR unit = 'USDT'),
  DROP CONSTRAINT quote_network_fee_usdt_path;
ALTER TABLE quote_network_fee
  ADD CONSTRAINT quote_network_fee_usdt_path CHECK (unit <> 'USDT' OR fee_usdt_minor = CASE coalesce(usdt_path, 'SWEPT')
    WHEN 'SWEPT' THEN activate_fee_usdt_minor + 2 * transfer_fee_usdt_minor
    WHEN 'FRESH' THEN activate_fee_usdt_minor + transfer_fee_usdt_minor
    ELSE transfer_fee_usdt_minor END);

-- IX150 (ADR 0038 §2.2): a trade is opened on the kind of account its price counted — a warm one (activated, on the
-- controller its fees were read from) for a price without an activation, one nobody used yet for a price with it.
CREATE FUNCTION inrp2p_guard_deposit_assignment_path() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_trade uuid;
  terms record;
  d record;
BEGIN
  v_trade := coalesce(NEW.trade_id, (SELECT o.trade_id FROM route_obligation o WHERE o.id = NEW.route_obligation_id));
  IF v_trade IS NULL THEN RETURN NEW; END IF;
  SELECT f.unit, coalesce(f.usdt_path, 'SWEPT') AS path, r.controller INTO terms
    FROM trade t JOIN quote_network_fee f ON f.quote_id = t.quote_id
    LEFT JOIN gasfree_fee_reading r ON r.id = f.gasfree_fee_reading_id
   WHERE t.id = v_trade;
  IF NOT FOUND OR terms.unit <> 'USDT' THEN RETURN NEW; END IF;
  SELECT address::text AS address, gasfree_controller INTO d FROM deposit_address WHERE id = NEW.deposit_address_id;
  IF terms.path = 'WARM' THEN
    IF NOT inrp2p_gasfree_active(d.address) OR d.gasfree_controller IS DISTINCT FROM terms.controller::text THEN
      RAISE EXCEPTION 'trade % was priced on a warm account: % is not an activated account of its controller', v_trade, d.address USING ERRCODE = 'IX150';
    END IF;
  ELSIF inrp2p_gasfree_active(d.address) THEN
    RAISE EXCEPTION 'trade % carries an activation: % is already activated', v_trade, d.address USING ERRCODE = 'IX150';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER deposit_assignment_path BEFORE INSERT ON deposit_assignment
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_deposit_assignment_path();


-- A meeting of two clients keeps the path its taker said yes to. NULL: a meeting made before this migration.
ALTER TABLE peer_match ADD COLUMN usdt_path text CHECK (usdt_path IN ('SWEPT', 'FRESH', 'WARM'));
CREATE INDEX peer_match_warm_idx ON peer_match (id) WHERE status = 'WAITING_MAKER' AND quote_id IS NULL AND usdt_path = 'WARM';


-- What a meeting left of a request (ADR 0033, amended): a request of the INRP2P exchange that continues exactly one other.
ALTER TABLE trade_request
  ADD COLUMN continues_request_id uuid REFERENCES trade_request (id),
  ADD CONSTRAINT trade_request_continues CHECK (continues_request_id IS NULL OR (desk_id IS NULL AND continues_request_id <> id));
CREATE UNIQUE INDEX trade_request_continues_once ON trade_request (continues_request_id) WHERE continues_request_id IS NOT NULL;

-- One more kind of note to a client, added to whatever kinds there are now.
DO $$
DECLARE
  def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
   WHERE conrelid = 'client_notification'::regclass AND conname = 'client_notification_kind_check';
  IF def IS NULL OR position('''PEER_DEAL_STARTED''' in def) = 0 THEN
    RAISE EXCEPTION 'client_notification_kind_check is not the list of kinds this migration extends';
  END IF;
  ALTER TABLE client_notification DROP CONSTRAINT client_notification_kind_check;
  EXECUTE 'ALTER TABLE client_notification ADD CONSTRAINT client_notification_kind_check '
    || replace(def, '''PEER_DEAL_STARTED''::text', '''PEER_DEAL_STARTED''::text, ''REQUEST_CONTINUES''::text');
  IF position('REQUEST_CONTINUES' in (SELECT pg_get_constraintdef(oid) FROM pg_constraint
       WHERE conrelid = 'client_notification'::regclass AND conname = 'client_notification_kind_check')) = 0 THEN
    RAISE EXCEPTION 'client_notification_kind_check was not extended';
  END IF;
END
$$;


-- 4. The network of a fee sweep is INRP2P's own ----------------------------------------------------------------------------

-- As 0041's, with one change: the network earmark of a fee sweep comes, like the sweep itself, from each swept trade's own
-- earnings at the address (IX130) — several trades' small fees together pay one transfer.
CREATE OR REPLACE FUNCTION inrp2p_guard_funding_allocation_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  src record;
  use_trade uuid;
  use_asset text;
  use_ok boolean;
  use_location text;
  use_purpose text;
BEGIN
  IF NEW.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'a funding allocation starts ACTIVE' USING ERRCODE = 'IX084';
  END IF;
  IF NOT inrp2p_trade_is_counterparty_funded(NEW.trade_id) THEN
    RAISE EXCEPTION 'trade % is not counterparty-funded', NEW.trade_id USING ERRCODE = 'IX084';
  END IF;
  SELECT * INTO src FROM funding_source
   WHERE kind = NEW.source_kind AND source_id = coalesce(NEW.source_leg_id, NEW.source_route_settlement_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'funding source % is not a confirmed incoming movement', coalesce(NEW.source_leg_id, NEW.source_route_settlement_id) USING ERRCODE = 'IX084';
  END IF;
  IF src.trade_id <> NEW.trade_id OR src.asset <> NEW.asset OR src.location <> NEW.location THEN
    RAISE EXCEPTION 'funding source belongs to trade % in % at %; the allocation is for % in % at %', src.trade_id, src.asset, src.location, NEW.trade_id, NEW.asset, NEW.location
      USING ERRCODE = 'IX084';
  END IF;
  IF NEW.use_leg_id IS NOT NULL THEN
    SELECT l.trade_id, l.asset,
           CASE NEW.use_kind
             WHEN 'CLIENT_PAYOUT' THEN l.side = 'EXCHANGE_TO_CLIENT' AND l.payer = 'EXCHANGE_ACCOUNT'
             ELSE l.side = 'REFUND_TO_CLIENT' END
      INTO use_trade, use_asset, use_ok
      FROM settlement_leg l WHERE l.id = NEW.use_leg_id;
    use_location := inrp2p_funding_use_location(NEW.use_leg_id, NULL);
  ELSIF NEW.use_chain_send_id IS NOT NULL THEN
    -- The network of a GasFree send (ADR 0022) is earmarked like its amount: from its own trade's USDT at the address.
    SELECT s.trade_id, s.asset,
           (s.purpose = NEW.use_kind AND s.purpose IN ('ROUTE_PAYMENT', 'ESCROW_RETURN', 'FEE_SWEEP')) OR (NEW.use_kind = 'NETWORK_FEE' AND s.fee_cap_usdt_minor IS NOT NULL),
           'TRON:' || s.from_address::text, s.purpose
      INTO use_trade, use_asset, use_ok, use_location, use_purpose
      FROM chain_send s WHERE s.id = NEW.use_chain_send_id;
    -- A fee sweep gathers what several completed trades earned at one address: each earmark — of the sweep, and of the
    -- network it pays (ADR 0038 §2.3) — is its own trade's, and never more than that trade may give up (IX130).
    IF use_purpose = 'FEE_SWEEP' AND NEW.use_kind IN ('FEE_SWEEP', 'NETWORK_FEE') THEN
      IF NEW.amount_minor > inrp2p_trade_sweepable(NEW.trade_id, NEW.location) THEN
        RAISE EXCEPTION 'trade % has not earned % of USDT at % to sweep', NEW.trade_id, NEW.amount_minor, NEW.location USING ERRCODE = 'IX130';
      END IF;
      use_trade := NEW.trade_id;
    END IF;
  ELSE
    SELECT o.trade_id, s.asset, s.flow = 'TO_ROUTE'
      INTO use_trade, use_asset, use_ok
      FROM route_settlement s JOIN route_obligation o ON o.id = s.route_obligation_id WHERE s.id = NEW.use_route_settlement_id;
    use_location := inrp2p_funding_use_location(NULL, NEW.use_route_settlement_id);
  END IF;
  IF use_trade IS DISTINCT FROM NEW.trade_id OR use_asset IS DISTINCT FROM NEW.asset OR NOT coalesce(use_ok, false) OR use_location IS DISTINCT FROM NEW.location THEN
    RAISE EXCEPTION 'funding use does not match: trade %, asset %, place % (allocation % at %)', use_trade, use_asset, use_location, NEW.asset, NEW.location
      USING ERRCODE = 'IX084';
  END IF;
  RETURN NEW;
END
$$;


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT SELECT (gasfree_controller) ON deposit_address TO inrp2p_readonly;
GRANT SELECT (usdt_path) ON quote_network_fee TO inrp2p_readonly;
GRANT SELECT (continues_request_id) ON trade_request TO inrp2p_readonly;
GRANT SELECT (usdt_path, pool_cooldown_seconds) ON network_fee_policy TO inrp2p_readonly;
GRANT EXECUTE ON FUNCTION inrp2p_gasfree_active(text), inrp2p_address_foreign(text), inrp2p_address_poolable(text) TO inrp2p_app, inrp2p_readonly;
