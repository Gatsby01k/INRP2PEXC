import 'server-only';
import { createDb, createPool, type Db } from '@inrp2p/db';
import { requiredEnv } from './env.ts';
import { databaseStartCheck } from './production-start.ts';

interface Databases {
  /** The application's handle (`int8` as bigint: amounts are exact). */
  readonly appDb: Db;
  /** Better Auth's handle on the same database (`int8` as number, which the library expects). */
  readonly authDb: Db;
}

let databases: Databases | undefined;

/**
 * The web app's database handles, and nothing else of its runtime (ADR 0021 §7).
 *
 * A page that only reads the database — the home page's market, the rate the Android widget shows, a quote link, the
 * traders' page — asks here, not `getRuntime()`: the runtime also builds both Better Auth instances, half a megabyte of
 * library a cold process would load and construct for a stranger who signs nothing in. The runtime takes its handles
 * from here too, so a process has one pool for the application and one for auth whichever it was asked for first.
 *
 * In production, neither pool sends a statement before the start-up check has passed on the database
 * (`databaseStartCheck`).
 */
export function getDatabases(): Databases {
  if (databases) return databases;
  const databaseUrl = requiredEnv('DATABASE_URL');
  const appPool = createPool({ connectionString: databaseUrl, applicationName: 'inrp2p-web', int8: 'bigint' });
  const ready = databaseStartCheck(appPool);
  databases = {
    appDb: createDb(appPool, ready ? { ready } : {}),
    authDb: createDb(createPool({ connectionString: databaseUrl, applicationName: 'inrp2p-web-auth', int8: 'number' }), ready ? { ready } : {}),
  };
  return databases;
}

/** The application's database handle, for a page or route that needs nothing else of the runtime. */
export function appDatabase(): Db {
  return getDatabases().appDb;
}
