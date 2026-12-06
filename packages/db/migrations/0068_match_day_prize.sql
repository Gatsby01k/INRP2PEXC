-- 0068: SuperCricket on India's match days — the side an innings is batted for, and a prize the owner pays (ADR 0050).
--
-- 1. `play_innings.side`: the side the batter picked from the game's own kits — India and the cities on any day, the two
--    playing sides on a match day. The day's runs of each side's counted innings are its fans' total.
-- 2. `play_day.awards_at`, `awards_by`: when, and by whom, a prize day was closed — its top places fixed as awards. Once.
-- 3. `play_award`: a place on a prize day's table and what it is paid, from the moment the day is closed. The winner asks
--    for it to their account's own TRC20 wallet; the owner records it paid, with the TRON transaction that carried it, or
--    records why it is not paid. The money leaves a wallet of the owner's own, outside INRP2P: nothing here touches the
--    exchange's wallets, an escrow or the ledger.
--
-- Which days have a prize, and what each place is paid, is in the code (`packages/robot/src/prize.ts`); what is owed is
-- fixed here when the day is closed. Entry is free: nothing is staked, and nothing is drawn by lot.
--
-- No error code belongs to this migration. 0001–0067 are not edited.


-- 1. The side an innings is batted for --------------------------------------------------------------------------------

-- A kit's name in the game: `india`, `mumbai`, `sri-lanka`. Null for an innings from before the sides were kept.
ALTER TABLE play_innings ADD COLUMN side text CHECK (side ~ '^[a-z]{2,12}(-[a-z]{2,12}){0,2}$');
-- A day's runs by side, of the innings that stand on it.
CREATE INDEX play_innings_side_idx ON play_innings (day, side) INCLUDE (runs) WHERE side IS NOT NULL AND day = played_on AND NOT too_true;


-- 2. When a prize day was closed ---------------------------------------------------------------------------------------

ALTER TABLE play_day
  ADD COLUMN awards_at timestamptz,
  ADD COLUMN awards_by text CHECK (length(awards_by) BETWEEN 1 AND 200),
  ADD CONSTRAINT play_day_awards_shape CHECK ((awards_at IS NULL) = (awards_by IS NULL));

-- A prize day is closed once: its places, once fixed, are never fixed again.
CREATE FUNCTION inrp2p_play_day_awards_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.awards_at IS NOT NULL AND (NEW.awards_at IS DISTINCT FROM OLD.awards_at OR NEW.awards_by IS DISTINCT FROM OLD.awards_by) THEN
    RAISE EXCEPTION 'play_day: % was closed already', OLD.day USING ERRCODE = 'IX041';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER play_day_awards_once BEFORE UPDATE ON play_day
  FOR EACH ROW EXECUTE FUNCTION inrp2p_play_day_awards_once();


-- 3. A place on a prize day, and what it is paid -----------------------------------------------------------------------

CREATE TABLE play_award (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  day           date NOT NULL REFERENCES play_day (day),
  place         smallint NOT NULL CHECK (place BETWEEN 1 AND 100),
  user_id       uuid NOT NULL REFERENCES auth_user (id),
  -- The innings that stood in that place, its runs, and the name it stood under when the day was closed.
  innings_id    uuid NOT NULL REFERENCES play_innings (id),
  runs          integer NOT NULL CHECK (runs >= 0),
  name          text NOT NULL CHECK (length(name) BETWEEN 2 AND 16),
  -- USDT, in millionths.
  amount_minor  bigint NOT NULL CHECK (amount_minor > 0),
  awarded_by    text NOT NULL CHECK (length(awarded_by) BETWEEN 1 AND 200),
  awarded_at    timestamptz NOT NULL DEFAULT inrp2p_now(),
  -- AWARDED: fixed, not asked for yet. CLAIMED: asked for, to the wallet below. PAID: sent. VOID: not paid, by the desk.
  status        text NOT NULL DEFAULT 'AWARDED' CHECK (status IN ('AWARDED', 'CLAIMED', 'PAID', 'VOID')),
  -- The winner's account and the TRC20 wallet of it the prize was asked for to, as they were then.
  client_id     uuid REFERENCES client (id),
  wallet_id     uuid REFERENCES crypto_wallet (id),
  address       inrp2p_tron_address,
  claimed_at    timestamptz,
  -- The TRON transaction that carried it, from the owner's own wallet.
  tx_hash       text UNIQUE CHECK (tx_hash ~ '^[0-9a-f]{64}$'),
  paid_by       text CHECK (length(paid_by) BETWEEN 1 AND 200),
  paid_at       timestamptz,
  voided_by     text CHECK (length(voided_by) BETWEEN 1 AND 200),
  voided_at     timestamptz,
  void_reason   text CHECK (length(void_reason) BETWEEN 3 AND 500),
  CONSTRAINT play_award_place UNIQUE (day, place),
  CONSTRAINT play_award_once UNIQUE (day, user_id),
  CONSTRAINT play_award_claim_shape CHECK (
    (client_id IS NULL) = (wallet_id IS NULL) AND (client_id IS NULL) = (address IS NULL) AND (client_id IS NULL) = (claimed_at IS NULL)),
  CONSTRAINT play_award_claimed CHECK ((status NOT IN ('CLAIMED', 'PAID') OR claimed_at IS NOT NULL) AND (status <> 'AWARDED' OR claimed_at IS NULL)),
  CONSTRAINT play_award_paid_shape CHECK (
    (status = 'PAID') = (tx_hash IS NOT NULL) AND (tx_hash IS NULL) = (paid_by IS NULL) AND (tx_hash IS NULL) = (paid_at IS NULL)),
  CONSTRAINT play_award_void_shape CHECK (
    (status = 'VOID') = (voided_at IS NOT NULL) AND (voided_at IS NULL) = (voided_by IS NULL) AND (voided_at IS NULL) = (void_reason IS NULL))
);
CREATE INDEX play_award_user_idx ON play_award (user_id, day DESC);
CREATE TRIGGER play_award_no_delete BEFORE DELETE OR TRUNCATE ON play_award
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();
-- Asked for, then paid — or not paid, by the desk, at any point before it is paid. A claim may move to another wallet of
-- the person's own until it is paid.
CREATE TRIGGER play_award_status BEFORE UPDATE ON play_award
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_status_transition('status', 'AWARDED>CLAIMED,AWARDED>VOID,CLAIMED>PAID,CLAIMED>VOID');
CREATE TRIGGER play_award_fixed BEFORE UPDATE ON play_award
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_immutable_columns('status', 'client_id', 'wallet_id', 'address', 'claimed_at', 'tx_hash', 'paid_by', 'paid_at', 'voided_by', 'voided_at', 'void_reason');


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT SELECT, INSERT ON play_award TO inrp2p_app;
GRANT UPDATE (status, client_id, wallet_id, address, claimed_at, tx_hash, paid_by, paid_at, voided_by, voided_at, void_reason) ON play_award TO inrp2p_app;
GRANT UPDATE (awards_at, awards_by) ON play_day TO inrp2p_app;
GRANT SELECT ON play_award TO inrp2p_readonly;
