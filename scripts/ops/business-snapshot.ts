// Business snapshot: where the exchange stands on the way to paid deals, read from one database.
//
//   node scripts/ops/business-snapshot.ts <env-file> [--url-var NAME] [--json]
//
// Read-only by construction, not by promise: every query runs inside one BEGIN READ ONLY transaction (checked before
// the first query), so any write fails in Postgres itself; the metrics login (metrics-login.sql) cannot write at all. It prints counts, states, ages and sums
// only — never a name, email, phone, address, account number, IP or id — so its output can go into a report, a
// pull request or an agent's context. Metric definitions: docs/ops/METRICS.md (keep the two in step).
//
// The env file is parsed, never sourced (values may contain `&`). Default variable: DATABASE_URL.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const args = process.argv.slice(2);
const envFile = args.find((a) => !a.startsWith('--'));
const urlVar = args.includes('--url-var') ? args[args.indexOf('--url-var') + 1] : 'DATABASE_URL';
const asJson = args.includes('--json');
if (!envFile || !urlVar) {
  console.error('usage: node scripts/ops/business-snapshot.ts <env-file> [--url-var NAME] [--json]');
  process.exit(2);
}

const env = Object.fromEntries(
  readFileSync(envFile, 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_][A-Z0-9_]*=/.test(l))
    .map((l) => {
      const i = l.indexOf('=');
      let v = l.slice(i + 1).trim();
      if (/^['"].*['"]$/.test(v)) v = v.slice(1, -1);
      return [l.slice(0, i), v];
    }),
);
const url = env[urlVar];
if (!url) {
  console.error(`${urlVar} is not set in ${envFile}`);
  process.exit(2);
}

// Modules come from INRP2P_ROOT when this checkout has no node_modules (a fresh worktree).
const root = process.env.INRP2P_ROOT ?? path.resolve(import.meta.dirname, '../..');
const pg = createRequire(path.join(root, 'packages/db/package.json'))('pg');
// No startup options: Neon's pooled endpoint refuses them (08P01). The limits are set inside the one transaction every
// query runs in instead, which a transaction pooler keeps on one server connection.
const client = new pg.Client({ connectionString: url, application_name: 'inrp2p-business-snapshot' });

// Every query returns aggregates only. A query that fails (older schema, missing grant) is reported, not fatal.
const QUERIES: Array<[section: string, label: string, sql: string]> = [
  ['system', 'schema', `select inrp2p_schema_version() as version`],
  // The heartbeat's config holds states and provider names only (apps/worker/src/main.ts `identity`).
  ['system', 'worker', `select release, round(extract(epoch from now() - beat_at))::int as beat_age_s, config from worker_heartbeat order by beat_at desc limit 1`],
  ['system', 'chain providers', `select provider, independence_group, round(extract(epoch from now() - last_ok_at))::int as ok_age_s, consecutive_failures from chain_provider_status order by provider`],
  ['system', 'new business', `select new_business, set_by like 'SYSTEM:%' as set_by_system, set_at from trading_control order by set_at desc, id desc limit 1`],
  ['system', 'pricing policy', `select auto_quote, rfq, reference_max_age_seconds, set_at from pricing_policy order by set_at desc, id desc limit 1`],
  ['system', 'market reference age', `select direction, round(extract(epoch from now() - max(created_at)))::int as age_s from rate_snapshot where kind = 'REFERENCE' and created_at > now() - interval '3 days' group by direction`],
  ['system', 'network policy', `select resource_mode, auto_send_enabled, fee_sweep_enabled from network_fee_policy order by set_at desc, id desc limit 1`],
  ['system', 'trader programme', `select auto_review, auto_assign, risk_policy is not null as limits_on, round(default_required_reserve_minor / 1e6, 2) as default_reserve_usdt from trader_program`],
  ['system', 'revenue wallet registered', `select count(*)::int as n from treasury_wallet where role = 'REVENUE' and status = 'ACTIVE'`],
  ['system', 'fee policy', `select own_deal_bps, network_deal_bps from fee_policy order by set_at desc limit 1`],
  ['system', 'peer matching', `select enabled, fee_bps, round(min_deal_usdt_minor / 1e6, 2) as min_deal_usdt, set_at from peer_policy order by set_at desc, id desc limit 1`],
  ['system', 'robot outreach', `select outreach, answers, set_at from robot_policy order by set_at desc, id desc limit 1`],
  ['system', 'pot spins', `select spins, pot_share_bps, set_at from spin_policy order by set_at desc, id desc limit 1`],

  ['clients', 'clients by status', `select status, count(*)::int as n from client group by 1 order by 1`],
  ['clients', 'clients joined', `select count(*) filter (where created_at > now() - interval '7 days')::int as last_7d, count(*) filter (where created_at > now() - interval '30 days')::int as last_30d, count(*)::int as all_time from client`],
  ['clients', 'people signing in', `select count(distinct user_id) filter (where at > now() - interval '7 days')::int as users_7d, count(distinct user_id) filter (where at > now() - interval '30 days')::int as users_30d, count(*)::int as sign_ins_all from sign_in`],
  ['clients', 'clients with an active bank account', `select count(distinct client_id)::int as n from bank_account where status = 'ACTIVE'`],
  ['clients', 'clients with an active wallet', `select count(distinct client_id)::int as n from crypto_wallet where status = 'ACTIVE'`],
  ['clients', 'UPI IDs by status', `select status, count(*)::int as n from upi_id group by 1 order by 1`],
  ['clients', 'reachable outside the app', `select (select count(*)::int from telegram_link where status = 'ACTIVE') as telegram, (select count(*)::int from push_subscription where status = 'ACTIVE') as push`],

  ['traders', 'traders by status', `select status, count(*)::int as n, count(*) filter (where available)::int as online from trader_profile group by 1 order by 1`],
  ['traders', 'trader sides by status', `select side, status, count(*)::int as n from trader_block group by 1, 2 order by 1, 2`],
  ['traders', 'reserve held (USDT)', `select count(*) filter (where bal > 0)::int as traders_with_reserve, round(coalesce(sum(bal), 0) / 1e6, 2) as total_usdt from (select a.id, sum(case when e.direction = 'CR' then e.amount_minor else -e.amount_minor end) as bal from ledger_account a join ledger_entry e on e.account_id = a.id where a.code like 'LIAB:TRADER_RESERVE%' group by a.id) r`],
  ['traders', 'traders: experience and activity', `select tp.status, coalesce(tp.p2p_experience, '-') as p2p_experience, count(*)::int as n, count(*) filter (where exists (select 1 from client_user cu join sign_in s on s.user_id = cu.user_id where cu.client_id = tp.client_id and s.at > now() - interval '7 days'))::int as signed_in_7d, round(avg(extract(epoch from now() - tp.approved_at)) / 86400, 1) as avg_days_approved from trader_profile tp group by 1, 2 order by 1, 2`],
  ['traders', 'review flags', `select tp.status, flag, count(*)::int as n from trader_profile tp cross join unnest(tp.auto_review_flags) as flag group by 1, 2 order by 1, 3 desc`],
  ['traders', 'desks by status', `select status, count(*)::int as n from desk group by 1 order by 1`],

  ['deals', 'requests (30d) by status', `select status, coalesce(no_price_reason, '-') as no_price_reason, count(*)::int as n from trade_request where created_at > now() - interval '30 days' group by 1, 2 order by 3 desc`],
  ['deals', 'requests open now', `select status, count(*)::int as n, count(*) filter (where waiting_until is not null)::int as waiting, round(extract(epoch from now() - min(created_at)) / 3600, 1) as oldest_h from trade_request where status in ('OPEN', 'QUOTED') group by 1`],
  ['deals', 'requests all time',`select count(*)::int as n, min(created_at) as first, max(created_at) as last from trade_request`],
  ['deals', 'quotes (30d) by status', `select status, count(*)::int as n from quote where created_at > now() - interval '30 days' group by 1 order by 2 desc`],
  ['deals', 'trades by state', `select lifecycle_state, count(*)::int as n from trade group by 1 order by 2 desc`],
  ['deals', 'completed trades', `select count(*)::int as n, round(coalesce(sum(base_minor), 0) / 1e6, 2) as usdt, min(completed_at) as first, max(completed_at) as last, count(*) filter (where completed_at > now() - interval '7 days')::int as last_7d from trade t join quote q on q.id = t.quote_id where t.lifecycle_state = 'COMPLETED'`],
  ['deals', 'trader orders (30d) by status', `select status, count(*)::int as n from trader_order where offered_at > now() - interval '30 days' group by 1 order by 2 desc`],
  ['deals', 'open exception cases', `select type, severity, subject_type, (trade_id is not null) as on_trade, count(*)::int as n, round(extract(epoch from now() - min(opened_at)) / 86400, 1) as oldest_days from exception_case where status in ('OPEN', 'IN_PROGRESS') group by 1, 2, 3, 4 order by 5 desc`],
  // How each finished trade ended: its last step, who took it (a person or which system job, never who), peer or not.
  ['deals', 'how trades ended', `select t.lifecycle_state, last.from_state, last.command, case when last.actor like 'SYSTEM%' then last.actor else 'person' end as by, (pm.id is not null) as peer, count(*)::int as n, round(avg(extract(epoch from last.at - first.at)) / 60)::int as avg_minutes from trade t join lateral (select from_state, command, actor, at from trade_transition x where x.trade_id = t.id order by x.id desc limit 1) last on true join lateral (select at from trade_transition x where x.trade_id = t.id order by x.id limit 1) first on true left join peer_match pm on pm.trade_id = t.id where t.lifecycle_state in ('COMPLETED', 'CANCELLED', 'REFUNDED', 'FAILED') group by 1, 2, 3, 4, 5 order by 6 desc`],
  // Who had to send the USDT in a started client↔client deal (the taker when it sells), how long the first yes had
  // waited for the second, and how each trade ended.
  ['deals', 'peer deals started', `select pm.direction as taker_direction, case when pm.direction = 'SELL_USDT' then 'taker' else 'maker' end as usdt_seller, t.lifecycle_state, count(*)::int as n, round(avg(extract(epoch from pm.maker_yes_at - pm.taker_yes_at)) / 60)::int as avg_minutes_between_yeses, round(avg(pm.base_minor) / 1e6, 2) as avg_usdt, round(avg(pm.network_allowance_minor) / 1e6, 2) as avg_network_usdt, round(avg(pm.fee_bps))::int as fee_bps from peer_match pm join trade t on t.id = pm.trade_id where pm.status = 'STARTED' group by 1, 2, 3 order by 4 desc`],
  ['deals', 'peer matches by status',`select status, coalesce(end_reason, '-') as end_reason, count(*)::int as n from peer_match group by 1, 2 order by 1, 3 desc`],
  ['deals', 'questions waiting for a person', `select status, channel, count(*)::int as n from robot_case where status = 'OPEN' group by 1, 2`],

  // Trader acquisition (ADR 0031): campaign tags only, never a visitor.
  ['growth', 'trader page visitors', `select count(*) filter (where first_at > now() - interval '7 days')::int as last_7d, count(*) filter (where first_at > now() - interval '30 days')::int as last_30d, count(*)::int as all_time from acquisition_visitor`],
  ['growth', 'trader page events (30d)', `select kind, count(*)::int as n, count(distinct visitor_id)::int as visitors from acquisition_event where at > now() - interval '30 days' group by 1 order by 2 desc`],
  ['growth', 'trader page sources (30d)', `select coalesce(source, '-') as source, coalesce(medium, '-') as medium, count(*)::int as visitors from acquisition_visitor where first_at > now() - interval '30 days' group by 1, 2 order by 3 desc limit 10`],
  ['growth', 'visitors who opened an account', `select count(distinct user_id)::int as n from acquisition_link`],
  ['growth', 'robot touches (7d)', `select mode, coalesce(channel, 'INBOX') as channel, count(*)::int as n from robot_touch where created_at > now() - interval '7 days' group by 1, 2 order by 3 desc`],

  // Amounts are scaled by each currency's own exponent (INR 2, USDT 6).
  ['money', 'revenue booked (ledger, by account kind)', `select split_part(a.code, ':', 2) as account, a.currency, round(sum(case when e.direction = 'CR' then e.amount_minor else -e.amount_minor end) / (10 ^ max(c.minor_unit_exponent))::numeric, 2) as amount from ledger_account a join ledger_entry e on e.account_id = a.id join currency c on c.code = a.currency where a.type = 'REVENUE' group by 1, 2 order by 1`],
  ['money', 'revenue booked last 7d', `select a.currency, round(coalesce(sum(case when e.direction = 'CR' then e.amount_minor else -e.amount_minor end), 0) / (10 ^ max(c.minor_unit_exponent))::numeric, 2) as amount from ledger_account a join ledger_entry e on e.account_id = a.id join ledger_journal j on j.id = e.journal_id join currency c on c.code = a.currency where a.type = 'REVENUE' and j.posted_at > now() - interval '7 days' group by 1`],
  // Every USDT transfer the scanner ever saw arrive, by who sent it and where it went (kinds only, no address).
  ['money', 'USDT received (all time)', `select payer_type, payee_type, state, count(*)::int as n, round(sum(amount_minor) / 1e6, 2) as usdt, min(detected_at) as first, max(detected_at) as last from crypto_transfer group by 1, 2, 3 order by 4 desc`],
  ['deals', 'exception cases (all time)', `select type, status, count(*)::int as n from exception_case group by 1, 2 order by 3 desc`],
  // Every ledger balance by account kind, to set beside what the chain shows (reconciliation).
  ['money', 'ledger balances by kind', `select a.type, split_part(a.code, ':', 2) as account, a.currency, count(distinct a.id)::int as accounts, round(sum(case when e.direction = 'DR' then e.amount_minor else -e.amount_minor end) / (10 ^ max(c.minor_unit_exponent))::numeric, 2) as debit_balance from ledger_account a join ledger_entry e on e.account_id = a.id join currency c on c.code = a.currency group by 1, 2, 3 having sum(case when e.direction = 'DR' then e.amount_minor else -e.amount_minor end) <> 0 order by 1, 2, 3`],
  // What the chain last showed in the exchange's own wallets, by role: no address.
  ['money', 'custody wallets (observed)', `select role, status, count(*)::int as n, round(sum(observed_balance_minor) / 1e6, 2) as usdt, round(extract(epoch from now() - max(observed_at)))::int as observed_age_s from treasury_wallet group by 1, 2 order by 1, 2`],
  ['money', 'network cost booked (ledger)',`select a.currency, round(sum(case when e.direction = 'DR' then e.amount_minor else -e.amount_minor end) / (10 ^ max(c.minor_unit_exponent))::numeric, 2) as amount from ledger_account a join ledger_entry e on e.account_id = a.id join currency c on c.code = a.currency where a.type = 'EXPENSE' group by 1`],

  ['health', 'outbox stuck >10 min', `select count(*)::int as n from outbox_event where dispatched_at is null and failed_at is null and created_at < now() - interval '10 minutes'`],
  ['health', 'outbox failed (7d)', `select type, count(*)::int as n from outbox_event where failed_at > now() - interval '7 days' group by 1 order by 2 desc limit 10`],
];

await client.connect();
const out: Record<string, Record<string, unknown>> = {};
try {
  await client.query('BEGIN READ ONLY');
  await client.query(`SET LOCAL statement_timeout = '15s'`);
  const { rows: mode } = await client.query('SHOW transaction_read_only');
  if (mode[0]?.transaction_read_only !== 'on') throw new Error('the transaction is not read-only; nothing was read');
  for (const [section, label, sql] of QUERIES) {
    await client.query('SAVEPOINT q');
    try {
      const { rows } = await client.query(sql);
      (out[section] ??= {})[label] = rows;
      await client.query('RELEASE SAVEPOINT q');
    } catch (error) {
      (out[section] ??= {})[label] = { error: (error as Error).message.slice(0, 160) };
      await client.query('ROLLBACK TO SAVEPOINT q');
    }
  }
  await client.query('ROLLBACK');
} finally {
  await client.end();
}

if (asJson) {
  console.log(JSON.stringify({ taken_at: new Date().toISOString(), ...out }, null, 2));
} else {
  console.log(`business snapshot ${new Date().toISOString()}`);
  for (const [section, entries] of Object.entries(out)) {
    console.log(`\n[${section}]`);
    for (const [label, value] of Object.entries(entries)) console.log(`  ${label}: ${JSON.stringify(value)}`);
  }
}
