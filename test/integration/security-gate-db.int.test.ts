import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { appendAuditDirect } from '@inrp2p/audit';
import { pgErrorCode } from '@inrp2p/db';
import { createTestDatabase, type TestDatabase } from '@inrp2p/db/testing';

/**
 * Security gate: what the application's database roles may do (docs/SECURITY.md §10).
 *
 * The web app connects as `inrp2p_app`, the worker as `inrp2p_worker` (a member of `inrp2p_app`, so it has every right
 * the web has, and its own), reports as `inrp2p_readonly`. The money is protected in the database itself, whatever the
 * code above it does: ledgers, journals and the audit trail refuse every change and delete, most tables let a role
 * change named columns only, and rows are deleted from a short list of tables. This file reads those rights from the
 * migrated schema, keeps all of them in a committed snapshot, and tries the obvious attacks as the web role.
 *
 * If this fails, do not regenerate the snapshot or widen a list to make it pass. A migration that grants a right shows
 * up here as a diff — the web deleting rows, a role creating objects, a function that runs with its owner's rights —
 * and each one is the owner's decision, written in the migration and in the lists below.
 */

const ROLES = ['inrp2p_app', 'inrp2p_worker', 'inrp2p_readonly'] as const;
const SHORT = { inrp2p_app: 'app', inrp2p_worker: 'worker', inrp2p_readonly: 'readonly' } as const;
/** Made by `test/global-setup.ts` for the test clock, not by a migration. */
const TEST_ONLY = new Set(['public.inrp2p_test_clock_permit']);

/** Tables a role may delete rows from, and why. Everywhere else a row, once written, stays. */
const DELETES: Record<string, string> = {
  'public.auth_account': 'Better Auth: unlinking Telegram removes its account row (ADR 0026).',
  'public.auth_passkey': 'Better Auth: an operator removes a passkey (ADR 0044).',
  'public.auth_rate_limit': 'Better Auth: its own request counters.',
  'public.auth_session': 'Better Auth: signing out, and expired sessions.',
  'public.auth_two_factor': 'The desk resets a client’s authenticator after confirming who is asking (client_user.reset_mfa).',
  'public.auth_user': 'Granted with Better Auth’s tables; nothing in the product deletes a user, and the endpoint that would is closed (SECURITY §7a). Revoking it is a migration: the owner’s call.',
  'public.auth_verification': 'Better Auth: a code is deleted when it is used or replaced.',
  'public.operator_permission_grant': 'Revoking an operator’s permission.',
  'public.operator_user_role': 'Revoking an operator’s role; a trigger keeps the last OWNER.',
  'public.rate_limit_counter': 'The worker drops counters older than a day.',
  'public.robot_exchange': 'Bhai’s conversations are swept after 90 days (privacy).',
};

/** Tables where a role may rewrite any column of a row. Everywhere else it may change named columns only, or none. */
const WHOLE_ROW_UPDATES: Record<string, string> = {
  'public.auth_account': 'Better Auth’s own table.',
  'public.auth_passkey': 'Better Auth’s own table.',
  'public.auth_rate_limit': 'Better Auth’s own table.',
  'public.auth_session': 'Better Auth’s own table; a trigger keeps each session on its surface.',
  'public.auth_two_factor': 'Better Auth’s own table.',
  'public.auth_user': 'Better Auth’s own table; kind and status are set by INRP2P only (input: false).',
  'public.auth_verification': 'Better Auth’s own table.',
  'public.chain_provider_status': 'The health of each TRON provider, rewritten on every check.',
  'public.github_pulse': 'GitHub’s pulse for the Pult (ADR 0045), rewritten on every run.',
  'public.session_activity': 'When a session was last used, for the idle timeout.',
  'public.worker_heartbeat': 'The worker’s heartbeat. The web may write it too: narrowing that to the worker is the owner’s decision 4 of 12-19.',
};

/** Functions that run with their owner's rights, and who may call them. */
const DEFINER_FUNCTIONS = [
  'public.inrp2p_enqueue_outbox_dispatch() app worker',
  'public.inrp2p_schema_version() app worker readonly',
];

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase('security_gate_db');
});
afterAll(async () => t.close());

const rows = async <R>(text: string): Promise<R[]> => (await t.ownerPool.query(text)).rows as R[];
const roleValues = `(values ${ROLES.map((r) => `('${r}')`).join(', ')}) r(role)`;

interface TableRights { readonly table: string; readonly kind: string; readonly role: string; readonly s: boolean; readonly i: boolean; readonly u: boolean; readonly someU: boolean; readonly d: boolean; readonly t: boolean; readonly r: boolean; readonly g: boolean }

async function tableRights(): Promise<TableRights[]> {
  const all = await rows<TableRights>(`
    select c.relnamespace::regnamespace::text || '.' || c.relname as table, c.relkind::text as kind, r.role,
           has_table_privilege(r.role, c.oid, 'SELECT') as s, has_table_privilege(r.role, c.oid, 'INSERT') as i,
           has_table_privilege(r.role, c.oid, 'UPDATE') as u, has_any_column_privilege(r.role, c.oid, 'UPDATE') as "someU",
           has_table_privilege(r.role, c.oid, 'DELETE') as d, has_table_privilege(r.role, c.oid, 'TRUNCATE') as t,
           has_table_privilege(r.role, c.oid, 'REFERENCES') as r, has_table_privilege(r.role, c.oid, 'TRIGGER') as g
      from pg_class c cross join ${roleValues}
     where c.relkind in ('r', 'p', 'v', 'm', 'f') and c.relnamespace = 'public'::regnamespace
     order by 1, 3`);
  return all.filter((x) => !TEST_ONLY.has(x.table));
}

const letters = (x: TableRights) => [x.s && 'S', x.i && 'I', x.u ? 'U' : x.someU && 'u', x.d && 'D', x.t && 'T', x.r && 'R', x.g && 'G'].filter(Boolean).join('') || '-';

describe('the database roles', () => {
  it('are plain group roles: no login, no superuser, nothing created, no replication, no way past row security', async () => {
    const roles = await rows<Record<string, unknown>>(`
      select rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls from pg_roles where rolname in (${ROLES.map((r) => `'${r}'`).join(', ')}) order by 1`);
    expect(roles).toEqual(ROLES.slice().sort().map((rolname) => ({ rolname, rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolcanlogin: false, rolreplication: false, rolbypassrls: false })));
    const memberships = await rows<{ role: string; of: string }>(`
      select m.rolname as role, g.rolname as of from pg_auth_members a join pg_roles m on m.oid = a.member join pg_roles g on g.oid = a.roleid
       where m.rolname in (${ROLES.map((r) => `'${r}'`).join(', ')}) order by 1, 2`);
    expect(memberships).toEqual([{ role: 'inrp2p_worker', of: 'inrp2p_app' }]);
  });

  it('create nothing in the application’s schema, and only the worker reaches the job queue’s', async () => {
    const schemas = await rows<{ schema: string; role: string; create: boolean; usage: boolean }>(`
      select n.nspname as schema, r.role, has_schema_privilege(r.role, n.oid, 'CREATE') as create, has_schema_privilege(r.role, n.oid, 'USAGE') as usage
        from pg_namespace n cross join ${roleValues} where n.nspname in ('public', 'graphile_worker') order by 1, 2`);
    expect(schemas).toEqual([
      { schema: 'graphile_worker', role: 'inrp2p_app', create: false, usage: false },
      { schema: 'graphile_worker', role: 'inrp2p_readonly', create: false, usage: false },
      { schema: 'graphile_worker', role: 'inrp2p_worker', create: true, usage: true },
      { schema: 'public', role: 'inrp2p_app', create: false, usage: true },
      { schema: 'public', role: 'inrp2p_readonly', create: false, usage: true },
      { schema: 'public', role: 'inrp2p_worker', create: false, usage: true },
    ]);
  });

  it('never truncate, reference or put a trigger on an application table, and the read-only role only reads', async () => {
    const rights = await tableRights();
    expect(rights.filter((x) => x.t || x.r || x.g).map((x) => `${x.table} ${x.role}`)).toEqual([]);
    expect(rights.filter((x) => x.role === 'inrp2p_readonly' && (x.i || x.someU || x.d)).map((x) => x.table)).toEqual([]);
    const sequences = await rows<{ seq: string }>(`
      select seq from (select c.relname as seq, c.oid from pg_class c where c.relkind = 'S' and c.relnamespace = 'public'::regnamespace offset 0) s
       where has_sequence_privilege('inrp2p_readonly', s.oid, 'UPDATE')`);
    expect(sequences).toEqual([]);
  });

  it('delete rows only from the tables listed here', async () => {
    const deleting = [...new Set((await tableRights()).filter((x) => x.d).map((x) => x.table))].sort();
    expect(deleting).toEqual(Object.keys(DELETES).sort());
  });

  it('rewrite whole rows only in the tables listed here, and change named columns everywhere else', async () => {
    const rewriting = [...new Set((await tableRights()).filter((x) => x.u).map((x) => x.table))].sort();
    expect(rewriting).toEqual(Object.keys(WHOLE_ROW_UPDATES).sort());
  });

  it('can call only the functions listed here that run with their owner’s rights', async () => {
    const fns = await rows<{ fn: string; app: boolean; worker: boolean; readonly: boolean }>(`
      select p.pronamespace::regnamespace::text || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as fn,
             has_function_privilege('inrp2p_app', p.oid, 'EXECUTE') as app, has_function_privilege('inrp2p_worker', p.oid, 'EXECUTE') as worker,
             has_function_privilege('inrp2p_readonly', p.oid, 'EXECUTE') as readonly
        from pg_proc p where p.prosecdef and p.pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace) order by 1`);
    expect(fns.map((f) => [f.fn, f.app && 'app', f.worker && 'worker', f.readonly && 'readonly'].filter(Boolean).join(' '))).toEqual(DEFINER_FUNCTIONS);
  });

  it('get nothing by default on tables a later migration creates', async () => {
    expect(await rows(`select defaclrole::regrole::text, defaclacl::text from pg_default_acl`)).toEqual([]);
  });

  it('keep every right, column and guard trigger exactly as committed', async () => {
    const lines: string[] = [
      '# What each database role may do, read from the migrated schema by test/integration/security-gate-db.int.test.ts.',
      '# S select, I insert, U update any column, u update the columns listed below only, D delete. A change here is the owner’s decision.',
      '',
    ];
    const byTable = new Map<string, TableRights[]>();
    for (const x of await tableRights()) byTable.set(x.table, [...(byTable.get(x.table) ?? []), x]);
    for (const [table, rs] of byTable) lines.push(`${table}${rs[0]!.kind === 'v' ? ' (view)' : ''}: ${rs.map((x) => `${SHORT[x.role as keyof typeof SHORT]}=${letters(x)}`).join(' ')}`);
    lines.push('', '# Columns a role may update where it may not update the whole row');
    const columns = await rows<{ table: string; role: string; cols: string }>(`
      select c.relname as table, r.role, string_agg(a.attname, ',' order by a.attname) as cols
        from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped cross join ${roleValues}
       where c.relkind in ('r', 'p') and c.relnamespace = 'public'::regnamespace
         and not has_table_privilege(r.role, c.oid, 'UPDATE') and has_column_privilege(r.role, c.oid, a.attnum, 'UPDATE')
       group by 1, 2 order by 1, 2`);
    for (const c of columns) lines.push(`public.${c.table} ${SHORT[c.role as keyof typeof SHORT]}: ${c.cols}`);
    lines.push('', '# Guard triggers (D delete, U update, I insert, T truncate)');
    const triggers = await rows<{ table: string; triggers: string }>(`
      select c.relname as table, string_agg(tg.tgname || '[' || concat_ws('', case when tg.tgtype & 8 = 8 then 'D' end, case when tg.tgtype & 16 = 16 then 'U' end,
               case when tg.tgtype & 4 = 4 then 'I' end, case when tg.tgtype & 32 = 32 then 'T' end) || '] ' || tg.tgfoid::regproc::text, ', ' order by tg.tgname) as triggers
        from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
       where not tg.tgisinternal and c.relnamespace = 'public'::regnamespace group by 1 order by 1`);
    for (const x of triggers) lines.push(`public.${x.table}: ${x.triggers}`);
    lines.push('', '# Sequences a role may use (u) or set (s)');
    const seqs = await rows<{ seq: string; rights: string }>(`
      select s.seq, string_agg(r.role || '=' || concat_ws('', case when has_sequence_privilege(r.role, s.oid, 'USAGE') then 'u' end, case when has_sequence_privilege(r.role, s.oid, 'UPDATE') then 's' end), ' ' order by r.role) as rights
        from (select c.relname as seq, c.oid from pg_class c where c.relkind = 'S' and c.relnamespace = 'public'::regnamespace offset 0) s cross join ${roleValues} group by 1 order by 1`);
    for (const x of seqs) lines.push(`public.${x.seq}: ${x.rights.replaceAll('inrp2p_', '')}`);
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./__snapshots__/security-gate-db.rights.txt');
  });
});

describe('what the web role cannot do, tried', () => {
  const refused = async (statement: string) => {
    const e = await sql.raw(statement).execute(t.app).then(() => null, (err: unknown) => err);
    return pgErrorCode(e);
  };

  it('cannot delete, rewrite or empty the ledger, the journal or the audit trail', async () => {
    expect(await refused('delete from audit_event')).toBe('42501');
    expect(await refused('delete from ledger_entry')).toBe('42501');
    expect(await refused('update ledger_entry set amount_minor = amount_minor * 2')).toBe('42501');
    expect(await refused('update ledger_journal set posted_by = posted_by')).toBe('42501');
    expect(await refused('truncate trade')).toBe('42501');
    expect(await refused('update trade set client_id = client_id')).toBe('42501');
  });

  it('cannot create anything, read the job queue, or change the schema’s history', async () => {
    expect(await refused('create table public.planted (id int)')).toBe('42501');
    expect(await refused('create function public.planted() returns int language sql as $$ select 1 $$')).toBe('42501');
    expect(await refused('select * from graphile_worker.jobs')).toBe('42501');
    expect(await refused('delete from schema_migration')).toBe('42501');
  });

  it('cannot erase an audit row even through the table’s owner: the trigger refuses everybody', async () => {
    const correlationId = randomUUID();
    await appendAuditDirect(t.app, { actorType: 'SYSTEM', actorId: null, surface: 'SYSTEM', correlationId, action: 'security_gate.probe', entityType: 'test', entityId: correlationId, after: {} });
    const owner = async (statement: string) => sql.raw(statement).execute(t.owner).then(() => null, (err: unknown) => err);
    expect(await owner(`delete from audit_event where correlation_id = '${correlationId}'`)).toBeInstanceOf(Error);
    expect(await owner(`update audit_event set action = 'rewritten' where correlation_id = '${correlationId}'`)).toBeInstanceOf(Error);
    expect((await sql<{ n: number }>`select count(*)::int as n from audit_event where correlation_id = ${correlationId} and action = 'security_gate.probe'`.execute(t.owner)).rows[0]!.n).toBe(1);
  });
});
