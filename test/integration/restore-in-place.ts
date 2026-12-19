import { inject } from 'vitest';
import pg from 'pg';

/**
 * A restore in place for the tests (FI-54): a copy of a test database kept on the same server — the same cluster, the same
 * timeline, as a managed platform's restore from its own history leaves it — brought back later under the database's
 * own name. Every session on it ends both times, as a restore ends them; the pools open new ones on their next query.
 */
const admin = async <T>(f: (c: pg.Client) => Promise<T>): Promise<T> => {
  const c = new pg.Client({ connectionString: inject('pgAdminUrl') });
  await c.connect();
  try {
    return await f(c);
  } finally {
    await c.end();
  }
};
const kick = (c: pg.Client, name: string) => c.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()', [name]);

/** The copy a restore will bring back: the database as it is now. */
export const backupInPlace = (name: string) => admin(async (c) => {
  await kick(c, name);
  await c.query(`create database ${name}_backup template ${name}`);
});

/** The copy brought back under the database's own name: whatever was written after it is gone. */
export const restoreInPlace = (name: string) => admin(async (c) => {
  await kick(c, name);
  await c.query(`alter database ${name} rename to ${name}_lost`);
  await c.query(`alter database ${name}_backup rename to ${name}`);
  await c.query(`drop database ${name}_lost with (force)`);
});
