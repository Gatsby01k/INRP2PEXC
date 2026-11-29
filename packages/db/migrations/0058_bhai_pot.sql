-- 0058 Bhai Pot (2026-11-29, ADR 0037): Bhai's visor is a slot machine.
--
-- 1. `spin_policy`: whether people can spin at all (OFF until the owner switches it on), the share of INRP2P's take on
--    each completed deal that goes into the Bhai Pot, and the two prizes in USDT (three sixes, three rupees). Append-only,
--    set by a person; the latest row is in force.
-- 2. `spin`: one spin, ever, per thing that earned it — a completed deal (`DEAL`, keyed by the trade), or a person's day
--    in India (`DAILY`, keyed by person and date). The reels and what they paid are drawn by the server when the spin is
--    played and kept: coins always, a prize in USDT sometimes, which INRP2P then pays to the client's wallet (`payout`).
-- 3. `spin_pot_entry`: the Bhai Pot as a ledger of its own — money put in by a person (`SEED`), the share of a completed
--    deal's take (`FEE_SHARE`, once per trade), and a jackpot paid out of it (`JACKPOT`, once per spin, negative). The pot
--    is the sum. Append-only.
--
-- Nothing here touches a deal, its escrow or the exchange's ledger: a prize is paid as its own transfer, recorded here.
--
-- 0001–0057 are not edited.


-- 1. What spins may do --------------------------------------------------------------------------------------------------

CREATE TABLE spin_policy (
  id                  uuid PRIMARY KEY DEFAULT uuidv7(),
  spins               text NOT NULL CHECK (spins IN ('OFF', 'ON')),
  -- Basis points of INRP2P's take on a completed deal that go into the pot.
  pot_share_bps       smallint NOT NULL CHECK (pot_share_bps BETWEEN 0 AND 5000),
  -- Micro-USDT. Zero: that combination pays coins instead of money.
  prize_six_minor     bigint NOT NULL CHECK (prize_six_minor BETWEEN 0 AND 10000000000),
  prize_rupees_minor  bigint NOT NULL CHECK (prize_rupees_minor BETWEEN 0 AND 10000000000),
  reason              text CHECK (length(reason) <= 500),
  set_by              text NOT NULL,
  set_at              timestamptz NOT NULL DEFAULT inrp2p_now()
);
CREATE INDEX spin_policy_set_idx ON spin_policy (set_at DESC, id DESC);
CREATE TRIGGER spin_policy_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON spin_policy
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();
INSERT INTO spin_policy (spins, pot_share_bps, prize_six_minor, prize_rupees_minor, reason, set_by)
VALUES ('OFF', 0, 0, 0, 'off until a person switches it on and sets the pot and the prizes', 'MIGRATION:0058');


-- 2. Spins --------------------------------------------------------------------------------------------------------------

CREATE TABLE spin (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  client_id       uuid NOT NULL REFERENCES client (id),
  user_id         uuid NOT NULL REFERENCES auth_user (id),
  source          text NOT NULL CHECK (source IN ('DEAL', 'DAILY')),
  -- DEAL: the trade's id; DAILY: the person and the IST date. One spin each, ever.
  source_key      text NOT NULL CHECK (length(source_key) BETWEEN 1 AND 80),
  trade_id        uuid REFERENCES trade (id),
  reels           text[] NOT NULL CHECK (cardinality(reels) = 3),
  outcome         text NOT NULL CHECK (outcome IN ('JACKPOT', 'SIX', 'RUPEES', 'TRIPLE', 'PAIR', 'SPIN')),
  coins           integer NOT NULL CHECK (coins BETWEEN 0 AND 1000),
  prize_minor     bigint NOT NULL DEFAULT 0 CHECK (prize_minor >= 0),
  payout          text NOT NULL DEFAULT 'NONE' CHECK (payout IN ('NONE', 'DUE', 'PAID')),
  payout_tx_hash  text CHECK (payout_tx_hash ~ '^[0-9a-f]{64}$'),
  paid_by         text,
  paid_at         timestamptz,
  policy_id       uuid NOT NULL REFERENCES spin_policy (id),
  created_at      timestamptz NOT NULL DEFAULT inrp2p_now(),
  UNIQUE (source, source_key),
  CHECK ((source = 'DEAL') = (trade_id IS NOT NULL)),
  CHECK ((payout = 'NONE') = (prize_minor = 0)),
  CHECK ((payout = 'PAID') = (payout_tx_hash IS NOT NULL AND paid_at IS NOT NULL AND paid_by IS NOT NULL))
);
CREATE INDEX spin_client_idx ON spin (client_id, created_at DESC);
CREATE INDEX spin_due_idx ON spin (created_at) WHERE payout = 'DUE';


-- 3. The Bhai Pot -------------------------------------------------------------------------------------------------------

CREATE TABLE spin_pot_entry (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  kind          text NOT NULL CHECK (kind IN ('SEED', 'FEE_SHARE', 'JACKPOT')),
  -- Micro-USDT; a jackpot is the pot paid out, so negative.
  amount_minor  bigint NOT NULL CHECK (amount_minor <> 0),
  trade_id      uuid UNIQUE REFERENCES trade (id),
  spin_id       uuid UNIQUE REFERENCES spin (id),
  note          text CHECK (length(note) <= 500),
  set_by        text,
  created_at    timestamptz NOT NULL DEFAULT inrp2p_now(),
  CHECK ((kind = 'FEE_SHARE') = (trade_id IS NOT NULL)),
  CHECK ((kind = 'JACKPOT') = (spin_id IS NOT NULL)),
  CHECK ((kind = 'JACKPOT') = (amount_minor < 0)),
  CHECK (kind <> 'SEED' OR set_by IS NOT NULL)
);
CREATE TRIGGER spin_pot_entry_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON spin_pot_entry
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT SELECT, INSERT ON spin_policy, spin, spin_pot_entry TO inrp2p_app;
GRANT UPDATE (payout, payout_tx_hash, paid_by, paid_at) ON spin TO inrp2p_app;
GRANT SELECT ON spin_policy, spin, spin_pot_entry TO inrp2p_readonly;
