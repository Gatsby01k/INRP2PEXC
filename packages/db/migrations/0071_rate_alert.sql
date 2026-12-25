-- 0071 "Tell me at ₹104": a rate alert in Telegram (2026-12-25, ADR 0056).
--
-- `rate_alert`: somebody who came to look at the price asks the bot to write once, when India's market reaches the one
-- they name. They need no account, so an alert holds their chat itself — and only while it is open: however it ends, the
-- chat's number is erased with it.
--
-- No error code belongs to this migration. 0001–0070 are not edited.

CREATE TABLE rate_alert (
  id                  uuid PRIMARY KEY DEFAULT uuidv7(),
  -- Telegram's number of the chat that asked. Erased when the alert ends.
  chat_id             bigint,
  -- The deal the person waits to do, and their price for one USDT: micro-rupees, a whole number of paise.
  direction           text NOT NULL CHECK (direction IN ('SELL_USDT', 'BUY_USDT')),
  price_micro         bigint NOT NULL CHECK (price_micro > 0 AND price_micro % 10000 = 0),
  -- The language they asked in: English, Hindi, Hindi in Latin letters.
  lang                text NOT NULL CHECK (lang IN ('en', 'hi', 'hg')),
  -- What stood on the site's slip, if anything did. It fills in the form behind the message's key, and decides nothing.
  amount_minor        bigint CHECK (amount_minor > 0),
  currency            text REFERENCES currency (code),
  -- WAITING for the price. REACHED: the worker saw it and the message is on its way; back to WAITING when the price has
  -- gone before the message did, or Telegram could not be reached. SENT once, FAILED when the chat refuses the bot or two
  -- messages went and nobody knows whether they arrived, STOPPED by the person or by their own later alert, EXPIRED when
  -- nobody's price came.
  status              text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'REACHED', 'SENT', 'FAILED', 'STOPPED', 'EXPIRED')),
  created_at          timestamptz NOT NULL DEFAULT inrp2p_now(),
  expires_at          timestamptz NOT NULL,
  sent_at             timestamptz,
  provider_message_id text CHECK (length(provider_message_id) BETWEEN 1 AND 64),
  last_error          text CHECK (length(last_error) <= 80),
  -- The messages that went, or may have gone, for this alert, and when the last of them did. A try is written down before
  -- its message goes and is taken back when Telegram says that it did not take it. One nobody answered for may have
  -- arrived: it goes once more, and there is never a third.
  tries               smallint NOT NULL DEFAULT 0 CHECK (tries BETWEEN 0 AND 2),
  tried_at            timestamptz,
  CONSTRAINT rate_alert_tried CHECK ((tries = 0) = (tried_at IS NULL) AND (status <> 'SENT' OR tries > 0)),
  CONSTRAINT rate_alert_amount CHECK ((amount_minor IS NULL) = (currency IS NULL)),
  CONSTRAINT rate_alert_runs_out CHECK (expires_at > created_at),
  CONSTRAINT rate_alert_chat_while_open CHECK ((status IN ('WAITING', 'REACHED')) = (chat_id IS NOT NULL)),
  CONSTRAINT rate_alert_sent CHECK ((status = 'SENT') = (sent_at IS NOT NULL) AND (sent_at IS NULL) = (provider_message_id IS NULL))
);
-- A chat waits for one price once. Its open alerts are found by the same index.
CREATE UNIQUE INDEX rate_alert_one_open ON rate_alert (chat_id, direction, price_micro) WHERE status IN ('WAITING', 'REACHED');
-- What the worker looks through at each reading of the market, and by when an alert has run out.
CREATE INDEX rate_alert_waiting ON rate_alert (direction, price_micro) WHERE status = 'WAITING';
CREATE INDEX rate_alert_runs_out_idx ON rate_alert (expires_at) WHERE status IN ('WAITING', 'REACHED');

-- An open alert may end in any way — one message tells every alert of its chat that the market has reached — and one that
-- has ended stays ended.
CREATE TRIGGER rate_alert_status BEFORE UPDATE ON rate_alert
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_status_transition('status',
    'WAITING>REACHED,WAITING>SENT,WAITING>FAILED,WAITING>STOPPED,WAITING>EXPIRED,REACHED>WAITING,REACHED>SENT,REACHED>FAILED,REACHED>STOPPED,REACHED>EXPIRED');
CREATE TRIGGER rate_alert_immutable BEFORE UPDATE ON rate_alert
  FOR EACH ROW EXECUTE FUNCTION inrp2p_guard_immutable_columns('chat_id', 'status', 'sent_at', 'provider_message_id', 'last_error', 'tries', 'tried_at');
CREATE TRIGGER rate_alert_no_delete BEFORE DELETE OR TRUNCATE ON rate_alert
  FOR EACH STATEMENT EXECUTE FUNCTION inrp2p_reject_mutation();


-- Grants ----------------------------------------------------------------------------------------------------------------

-- The bot's webhook (the web) writes an alert down and stops it; the worker, a member of the same role, sends it.
GRANT SELECT, INSERT ON rate_alert TO inrp2p_app;
GRANT UPDATE (chat_id, status, sent_at, provider_message_id, last_error, tries, tried_at) ON rate_alert TO inrp2p_app;
-- Reports see everything but whose chat it is.
GRANT SELECT (id, direction, price_micro, lang, amount_minor, currency, status, created_at, expires_at, sent_at, last_error, tries, tried_at) ON rate_alert TO inrp2p_readonly;
