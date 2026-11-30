-- The metrics login: what scripts/ops/business-snapshot.ts may read, and nothing else (backlog OPS-08).
--
-- Why a login of its own: the snapshot is read-only by its session settings, but the URL it ran with was the schema
-- owner's, which could do anything. This login can only SELECT the columns below — counts, states, times and amounts.
-- No name, email, phone, address, account number, IP, chain address or document is granted, so even a mistaken or
-- hostile query through it cannot read them. Postgres enforces it, not the script.
--
-- How (the owner, once per database; nothing here holds a secret):
--   1. Neon console → the production branch → Roles → New role `inrp2p_metrics` (Neon generates the password).
--   2. SQL editor, as the owner role (neondb_owner): run this file. Re-run it after a migration that the snapshot
--      starts reading new columns from; it starts by taking everything away, so it is safe to repeat.
--   3. Put its connection string in ~/.config/inrp2p-metrics/metrics.env as DATABASE_URL (folder 0700, file 0600) —
--      not under ~/.config/inrp2p/, which agents may not read (.claude/settings.json) — then:
--        node scripts/ops/business-snapshot.ts ~/.config/inrp2p-metrics/metrics.env
--
-- Keep this file and the snapshot's queries in step: a column the snapshot reads must be granted here.

BEGIN;

-- Start clean: whatever this login could do before, it can only do what follows.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM inrp2p_metrics;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM inrp2p_metrics;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM inrp2p_metrics;
GRANT USAGE ON SCHEMA public TO inrp2p_metrics;

ALTER ROLE inrp2p_metrics SET default_transaction_read_only = on;
ALTER ROLE inrp2p_metrics SET statement_timeout = '15s';
ALTER ROLE inrp2p_metrics CONNECTION LIMIT 2;

GRANT EXECUTE ON FUNCTION inrp2p_schema_version() TO inrp2p_metrics;

-- system
GRANT SELECT (release, beat_at, config)                                ON worker_heartbeat   TO inrp2p_metrics;
GRANT SELECT (provider, independence_group, last_ok_at, consecutive_failures) ON chain_provider_status TO inrp2p_metrics;
GRANT SELECT (id, new_business, set_by, set_at)                        ON trading_control    TO inrp2p_metrics;
GRANT SELECT (id, auto_quote, rfq, reference_max_age_seconds, set_at)  ON pricing_policy     TO inrp2p_metrics;
GRANT SELECT (kind, direction, created_at)                             ON rate_snapshot      TO inrp2p_metrics;
GRANT SELECT (id, resource_mode, auto_send_enabled, fee_sweep_enabled, set_at) ON network_fee_policy TO inrp2p_metrics;
GRANT SELECT (auto_review, auto_assign, risk_policy, default_required_reserve_minor) ON trader_program TO inrp2p_metrics;
GRANT SELECT (role, status, observed_balance_minor, observed_at)       ON treasury_wallet    TO inrp2p_metrics;
GRANT SELECT (own_deal_bps, network_deal_bps, set_at)                  ON fee_policy         TO inrp2p_metrics;
GRANT SELECT (id, enabled, fee_bps, min_deal_usdt_minor, set_at)      ON peer_policy        TO inrp2p_metrics;
GRANT SELECT (id, outreach, answers, set_at)                           ON robot_policy       TO inrp2p_metrics;
GRANT SELECT (id, spins, pot_share_bps, set_at)                        ON spin_policy        TO inrp2p_metrics;

-- clients (ids only to count distinct people and clients; never names or contacts)
GRANT SELECT (status, created_at)                                      ON client             TO inrp2p_metrics;
GRANT SELECT (user_id, at)                                             ON sign_in            TO inrp2p_metrics;
GRANT SELECT (client_id, status)                                       ON bank_account       TO inrp2p_metrics;
GRANT SELECT (client_id, status)                                       ON crypto_wallet      TO inrp2p_metrics;
GRANT SELECT (status)                                                  ON upi_id             TO inrp2p_metrics;
GRANT SELECT (status)                                                  ON telegram_link      TO inrp2p_metrics;
GRANT SELECT (status)                                                  ON push_subscription  TO inrp2p_metrics;

-- traders
GRANT SELECT (client_id, status, available, p2p_experience, approved_at, auto_review_flags) ON trader_profile TO inrp2p_metrics;
GRANT SELECT (client_id, user_id)                                      ON client_user        TO inrp2p_metrics;
GRANT SELECT (side, status)                                            ON trader_block       TO inrp2p_metrics;
GRANT SELECT (status)                                                  ON desk               TO inrp2p_metrics;

-- deals
GRANT SELECT (status, no_price_reason, created_at, waiting_until)      ON trade_request      TO inrp2p_metrics;
GRANT SELECT (id, status, created_at, base_minor)                      ON quote              TO inrp2p_metrics;
GRANT SELECT (id, quote_id, lifecycle_state, completed_at)             ON trade              TO inrp2p_metrics;
GRANT SELECT (status, offered_at)                                      ON trader_order       TO inrp2p_metrics;
GRANT SELECT (type, severity, status, subject_type, trade_id, opened_at) ON exception_case    TO inrp2p_metrics;
GRANT SELECT (id, status, end_reason, trade_id, direction, base_minor, network_allowance_minor, fee_bps, taker_yes_at, maker_yes_at) ON peer_match TO inrp2p_metrics;
GRANT SELECT (id, trade_id, from_state, command, actor, at)            ON trade_transition   TO inrp2p_metrics;
GRANT SELECT (status, channel)                                         ON robot_case         TO inrp2p_metrics;

-- growth (campaign tags and kinds; never a visitor's click id, referrer or the person behind a link)
GRANT SELECT (first_at, source, medium)                                ON acquisition_visitor TO inrp2p_metrics;
GRANT SELECT (visitor_id, kind, at)                                    ON acquisition_event  TO inrp2p_metrics;
GRANT SELECT (user_id)                                                 ON acquisition_link   TO inrp2p_metrics;
GRANT SELECT (mode, channel, created_at)                               ON robot_touch        TO inrp2p_metrics;

-- money (the ledger's own shape: accounts, amounts, times — no counterparties)
GRANT SELECT (id, code, type, currency)                                ON ledger_account     TO inrp2p_metrics;
GRANT SELECT (account_id, journal_id, direction, amount_minor)         ON ledger_entry       TO inrp2p_metrics;
GRANT SELECT (id, posted_at)                                           ON ledger_journal     TO inrp2p_metrics;
GRANT SELECT (code, minor_unit_exponent)                               ON currency           TO inrp2p_metrics;

GRANT SELECT (payer_type, payee_type, state, amount_minor, detected_at) ON crypto_transfer  TO inrp2p_metrics;

-- health
GRANT SELECT (type, created_at, dispatched_at, failed_at)              ON outbox_event       TO inrp2p_metrics;

COMMIT;
