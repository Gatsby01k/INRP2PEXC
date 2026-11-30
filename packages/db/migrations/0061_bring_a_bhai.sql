-- 0061: Bring a bhai (ADR 0039) — a person's invite link, the people who opened an account through it, and a share of
-- INRP2P's own fee on every deal those people complete, paid to the one who invited them in USDT.
--
-- 1. `bhai_policy`: whether the programme runs, the share of INRP2P's take on an invited person's deal (basis points),
--    for how many months after they joined, and the least a person can withdraw. Append-only; the latest row is in force.
-- 2. `bhai_code`: each person's own code (the `/b/{code}` link), made the first time they open Bring a bhai.
-- 3. `bhai_referral`: who invited whom — one row per invited person, written when their new account claimed the code
--    they arrived with. Append-only.
-- 4. `bhai_reward`: what each completed deal of an invited person earned the one who invited them — once a deal and
--    invitation, from INRP2P's own take on it. Append-only.
-- 5. `bhai_payout`: a withdrawal asked for, to the person's own wallet, and its TRON transaction once INRP2P sent it.
--
-- Nothing here touches a deal, its escrow or the exchange's ledger: a reward is a share of a fee already earned, paid as
-- its own transfer. Also drops Bhai Pot's tables (migration 0058, withdrawn: TD-49), which nothing reads.
--
-- 0001–0060 are not edited.


-- 0. Bhai Pot, withdrawn ------------------------------------------------------------------------------------------------

DROP TABLE spin_pot_entry;
DROP TABLE spin;
DROP TABLE spin_policy;


-- 1. The programme's terms ----------------------------------------------------------------------------------------------

CREATE TABLE bhai_policy (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  programme          text NOT NULL CHECK (programme IN ('OFF', 'ON')),
  -- Basis points of INRP2P's take on an invited person's completed deal that go to the one who invited them.
  share_bps          smallint NOT NULL CHECK (share_bps BETWEEN 0 AND 5000),
  -- Months after the invited person joined during which their deals earn.
  months             smallint NOT NULL CHECK (months BETWEEN 1 AND 36),
  -- Micro-USDT: the least that can be withdrawn at once.
  min_payout_minor   bigint NOT NULL CHECK (min_payout_minor BETWEEN 1000000 AND 1000000000),
  reason             text CHECK (length(reason) <= 500),
  set_by             text NOT NULL,
  set_at             timestamptz NOT NULL DEFAULT inrp2p_now()
);
CREATE INDEX bhai_policy_set_idx ON bhai_policy (set_at DESC, id DESC);
CREATE TRIGGER bhai_policy_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON bhai_policy
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();
INSERT INTO bhai_policy (programme, share_bps, months, min_payout_minor, reason, set_by)
VALUES ('OFF', 2000, 6, 10000000, 'off until a person switches it on', 'MIGRATION:0061');


-- 2. Codes --------------------------------------------------------------------------------------------------------------

CREATE TABLE bhai_code (
  user_id     uuid PRIMARY KEY REFERENCES auth_user (id),
  code        text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{4,16}$'),
  created_at  timestamptz NOT NULL DEFAULT inrp2p_now()
);
CREATE TRIGGER bhai_code_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON bhai_code
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- 3. Who invited whom ---------------------------------------------------------------------------------------------------

CREATE TABLE bhai_referral (
  id                  uuid PRIMARY KEY DEFAULT uuidv7(),
  referrer_user_id    uuid NOT NULL REFERENCES auth_user (id),
  referrer_client_id  uuid NOT NULL REFERENCES client (id),
  invitee_user_id     uuid NOT NULL UNIQUE REFERENCES auth_user (id),
  invitee_client_id   uuid NOT NULL UNIQUE REFERENCES client (id),
  code                text NOT NULL,
  joined_at           timestamptz NOT NULL DEFAULT inrp2p_now(),
  ends_at             timestamptz NOT NULL,
  CHECK (referrer_user_id <> invitee_user_id),
  CHECK (referrer_client_id <> invitee_client_id),
  CHECK (ends_at > joined_at)
);
CREATE INDEX bhai_referral_referrer_idx ON bhai_referral (referrer_user_id, joined_at DESC);
CREATE TRIGGER bhai_referral_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON bhai_referral
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- 4. What each deal earned ----------------------------------------------------------------------------------------------

CREATE TABLE bhai_reward (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  referral_id       uuid NOT NULL REFERENCES bhai_referral (id),
  trade_id          uuid NOT NULL REFERENCES trade (id),
  referrer_user_id  uuid NOT NULL REFERENCES auth_user (id),
  -- Micro-USDT: share_bps of INRP2P's take on the deal.
  amount_minor      bigint NOT NULL CHECK (amount_minor > 0),
  share_bps         smallint NOT NULL CHECK (share_bps BETWEEN 1 AND 5000),
  created_at        timestamptz NOT NULL DEFAULT inrp2p_now(),
  UNIQUE (referral_id, trade_id)
);
CREATE INDEX bhai_reward_referrer_idx ON bhai_reward (referrer_user_id, created_at DESC);
CREATE TRIGGER bhai_reward_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON bhai_reward
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- 5. Withdrawals --------------------------------------------------------------------------------------------------------

CREATE TABLE bhai_payout (
  id                uuid PRIMARY KEY DEFAULT uuidv7(),
  referrer_user_id  uuid NOT NULL REFERENCES auth_user (id),
  client_id         uuid NOT NULL REFERENCES client (id),
  amount_minor      bigint NOT NULL CHECK (amount_minor > 0),
  wallet_id         uuid NOT NULL REFERENCES crypto_wallet (id),
  address           text NOT NULL,
  status            text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'PAID')),
  tx_hash           text UNIQUE CHECK (tx_hash ~ '^[0-9a-f]{64}$'),
  requested_at      timestamptz NOT NULL DEFAULT inrp2p_now(),
  paid_by           text,
  paid_at           timestamptz,
  CHECK ((status = 'PAID') = (tx_hash IS NOT NULL AND paid_by IS NOT NULL AND paid_at IS NOT NULL))
);
CREATE INDEX bhai_payout_referrer_idx ON bhai_payout (referrer_user_id, requested_at DESC);
CREATE INDEX bhai_payout_due_idx ON bhai_payout (requested_at) WHERE status = 'REQUESTED';
-- One withdrawal waiting at a time per person.
CREATE UNIQUE INDEX bhai_payout_one_open ON bhai_payout (referrer_user_id) WHERE status = 'REQUESTED';


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT SELECT, INSERT ON bhai_policy, bhai_code, bhai_referral, bhai_reward, bhai_payout TO inrp2p_app;
GRANT UPDATE (status, tx_hash, paid_by, paid_at) ON bhai_payout TO inrp2p_app;
GRANT SELECT ON bhai_policy, bhai_code, bhai_referral, bhai_reward, bhai_payout TO inrp2p_readonly;
