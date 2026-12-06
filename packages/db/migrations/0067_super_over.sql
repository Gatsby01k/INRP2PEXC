-- 0067: SuperCricket — a day's balls, its table and the cap (ADR 0048).
--
-- The game a person plays while a request waits (D-41) gets a day of its own: everybody who bats on one of India's
-- calendar days is bowled the same balls, the best innings of each signed-in person stands on that day's table, and
-- whoever is on top of it wears the cap until somebody makes more.
--
-- 1. `play_policy`: whether the table and the cap are kept and shown. Append-only; the latest row is in force.
-- 2. `play_batter`: the name a person chose to stand on a table under, whether the desk took them off it, and how many
--    times today they were told that their cap was taken.
-- 3. `play_innings`: every innings posted, as its swings — the runs beside them are counted by the server from those
--    swings, never taken from the browser. One nobody is signed in for carries the hash of a secret its browser keeps,
--    so the person can put their name to it once they sign in.
-- 4. `play_best`: each person's best innings of a day — what a table is read from.
-- 5. `play_day`: who wears a day's cap, and since when. It stays as the day's result once the day is over.
--
-- Nothing here touches a deal, a price, an escrow or the ledger, and nothing is staked, won or paid: a table is a table.
-- A cap that changes heads is told to the head it left through the outbox, as every other note is.
--
-- No error code belongs to this migration. 0001–0066 are not edited.


-- 1. Whether the table is kept -----------------------------------------------------------------------------------------

CREATE TABLE play_policy (
  id      uuid PRIMARY KEY DEFAULT uuidv7(),
  -- OFF: the game is still a game, with nothing posted, no table and no cap.
  board   text NOT NULL CHECK (board IN ('OFF', 'ON')),
  reason  text CHECK (length(reason) <= 500),
  set_by  text NOT NULL,
  set_at  timestamptz NOT NULL DEFAULT inrp2p_now()
);
CREATE INDEX play_policy_set_idx ON play_policy (set_at DESC, id DESC);
CREATE TRIGGER play_policy_no_update BEFORE UPDATE OR DELETE OR TRUNCATE ON play_policy
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();
INSERT INTO play_policy (board, reason, set_by)
VALUES ('ON', 'on from the start: a table of a game, nothing is paid', 'MIGRATION:0067');


-- 2. Who bats under which name ------------------------------------------------------------------------------------------

CREATE TABLE play_batter (
  user_id        uuid PRIMARY KEY REFERENCES auth_user (id),
  -- Two to sixteen characters of the person's own choosing: letters and digits, with a space, a dot, a hyphen or an
  -- underscore inside.
  name           text NOT NULL CHECK (name ~ '^[A-Za-z0-9][A-Za-z0-9 ._-]{0,14}[A-Za-z0-9.]$' AND name !~ '[ ._-]{2}'),
  named_at       timestamptz NOT NULL DEFAULT inrp2p_now(),
  -- Taken off the tables by the desk: nothing of this person's shows, and no cap is theirs, until they are put back.
  struck_at      timestamptz,
  struck_by      text CHECK (length(struck_by) BETWEEN 1 AND 200),
  strike_reason  text CHECK (length(strike_reason) BETWEEN 3 AND 500),
  -- India's day on which this person was last told that their cap was taken, and how many times that day.
  told_on        date,
  told           smallint NOT NULL DEFAULT 0 CHECK (told BETWEEN 0 AND 100),
  CONSTRAINT play_batter_strike_shape CHECK ((struck_at IS NULL) = (struck_by IS NULL) AND (struck_at IS NULL) = (strike_reason IS NULL))
);
CREATE TRIGGER play_batter_no_delete BEFORE DELETE OR TRUNCATE ON play_batter
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- 3. Every innings, as its swings ---------------------------------------------------------------------------------------

CREATE TABLE play_innings (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  -- The browser's own name for this innings: sent twice, it is one innings.
  ref         uuid NOT NULL UNIQUE,
  -- The address a friend is sent to beat it: /supercricket/c/{code}. No 0/o, 1/l/i, so one read aloud is typed right.
  code        text NOT NULL UNIQUE CHECK (code ~ '^[a-hjkmnp-z2-9]{8}$'),
  -- Whose balls it was bowled: the day they belong to, in India.
  day         date NOT NULL,
  -- India's day it was played on. Only an innings played on its own balls' day stands on that day's table.
  played_on   date NOT NULL,
  user_id     uuid REFERENCES auth_user (id),
  -- SHA-256 of the secret the browser of somebody not signed in keeps, to put their name to the innings later.
  claim_hash  text CHECK (claim_hash ~ '^[0-9a-f]{64}$'),
  -- Counted by the server from `taps`.
  runs        integer NOT NULL CHECK (runs BETWEEN 0 AND 100000),
  overs       smallint NOT NULL CHECK (overs BETWEEN 1 AND 40),
  balls       smallint NOT NULL CHECK (balls BETWEEN 1 AND 240),
  sixes       smallint NOT NULL CHECK (sixes >= 0),
  fours       smallint NOT NULL CHECK (fours >= 0),
  perfects    smallint NOT NULL CHECK (perfects >= 0),
  top_mult    smallint NOT NULL CHECK (top_mult BETWEEN 1 AND 5),
  -- All out — or stopped where it stood, when the game made way for a price.
  all_out     boolean NOT NULL,
  -- Each ball's swing in milliseconds from the ball reaching the bat, early being negative; null for a ball nobody
  -- swung at.
  taps        smallint[] NOT NULL,
  -- Swung closer to the ball, ball after ball, than a hand gets: kept, and never on a table.
  too_true    boolean NOT NULL DEFAULT false,
  -- The innings this one was played to beat (a friend's link).
  answers     uuid REFERENCES play_innings (id),
  created_at  timestamptz NOT NULL DEFAULT inrp2p_now(),
  CONSTRAINT play_innings_taps_shape CHECK (cardinality(taps) = balls),
  CONSTRAINT play_innings_one_owner CHECK (user_id IS NULL OR claim_hash IS NULL)
);
CREATE INDEX play_innings_user_idx ON play_innings (user_id, day, runs DESC) WHERE user_id IS NOT NULL;
CREATE INDEX play_innings_day_idx ON play_innings (day, created_at);
CREATE TRIGGER play_innings_no_delete BEFORE DELETE OR TRUNCATE ON play_innings
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();
-- Nothing of an innings changes once it is posted, except whose it is — once, from nobody's to a person's.
CREATE TRIGGER play_innings_fixed BEFORE UPDATE ON play_innings
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_immutable_columns('user_id', 'claim_hash');


-- 4. Each person's best of a day ----------------------------------------------------------------------------------------

CREATE TABLE play_best (
  day         date NOT NULL,
  user_id     uuid NOT NULL REFERENCES auth_user (id),
  innings_id  uuid NOT NULL REFERENCES play_innings (id),
  runs        integer NOT NULL CHECK (runs >= 0),
  -- When that innings was posted: of two equal scores the earlier stands higher.
  at          timestamptz NOT NULL,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX play_best_board_idx ON play_best (day, runs DESC, at);


-- 5. Who wears a day's cap ----------------------------------------------------------------------------------------------

CREATE TABLE play_day (
  day             date PRIMARY KEY,
  cap_user_id     uuid REFERENCES auth_user (id),
  cap_innings_id  uuid REFERENCES play_innings (id),
  cap_runs        integer,
  cap_since       timestamptz,
  CONSTRAINT play_day_cap_shape CHECK (
    (cap_user_id IS NULL) = (cap_innings_id IS NULL) AND (cap_user_id IS NULL) = (cap_runs IS NULL) AND (cap_user_id IS NULL) = (cap_since IS NULL))
);


-- Grants ----------------------------------------------------------------------------------------------------------------

GRANT SELECT, INSERT ON play_policy, play_batter, play_innings, play_best, play_day TO inrp2p_app;
GRANT UPDATE (name, named_at, struck_at, struck_by, strike_reason, told_on, told) ON play_batter TO inrp2p_app;
GRANT UPDATE (user_id, claim_hash) ON play_innings TO inrp2p_app;
GRANT UPDATE (innings_id, runs, at) ON play_best TO inrp2p_app;
GRANT UPDATE (cap_user_id, cap_innings_id, cap_runs, cap_since) ON play_day TO inrp2p_app;
GRANT SELECT ON play_policy, play_batter, play_innings, play_best, play_day TO inrp2p_readonly;
