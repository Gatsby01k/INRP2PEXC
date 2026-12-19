import { headers } from 'next/headers';
import { hitRateLimit } from '@inrp2p/commands';
import { isDomainError } from '@inrp2p/kernel';
import { deskNameState, nextDeskNumber } from '@inrp2p/traders';
import { isDeskName } from '../../../components/desk-name.ts';
import { appDatabase } from '../../../server/database.ts';
import { callerIpHash } from '../../../server/link.ts';
import { getRuntime } from '../../../server/runtime.ts';
import { surfaceForHost } from '../../../server/surface.ts';

export const dynamic = 'force-dynamic';

const json = (body: unknown, cache: string, status = 200, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': cache, ...extra } });

/** Names to offer when the one asked for is gone: the same name, said as a desk would say it. */
const ALTERNATIVES = ['otc', 'desk', 'exchange'] as const;

/**
 * Lookups per ten minutes (SECURITY §7): from one address, enough for anyone trying names in the field; from everyone
 * together, enough for a busy day. A lookup reads the desks up to four times, so past these a scan of names is told to
 * wait instead of being answered from the database.
 */
const WINDOW_SECONDS = 600;
const PER_ADDRESS = 120;
const FROM_EVERYONE = 3000;

/** The next desk's number changes only when a desk opens: a minute old is fine for a line of text, and costs no read. */
const NEXT_KEPT_MS = 60_000;
let nextKept: { readonly value: number; readonly at: number } | null = null;
async function nextNumber(db: ReturnType<typeof appDatabase>): Promise<number> {
  if (nextKept && Date.now() - nextKept.at < NEXT_KEPT_MS) return nextKept.value;
  const value = await nextDeskNumber(db);
  nextKept = { value, at: Date.now() };
  return value;
}

/**
 * Whether an address is free for a desk (ADR 0052) — what the claim field on the trader page asks while a visitor types
 * the name their clients know them by — and the number the next desk to go live will be given. On the public host only.
 *
 * It says nothing a visitor could not learn by opening `inrp2p.com/<name>` and holds nothing: the name becomes a desk's
 * when the desk is opened, by the rule `desk.open` applies. All it writes is the count of lookups above. The edge keeps an
 * answer for half a minute, so a crowd typing the same name is one read; without a name the answer is the number alone,
 * kept for five minutes.
 */
export async function GET(request: Request) {
  if (surfaceForHost((await headers()).get('host'), getRuntime().hosts) !== 'PUBLIC') return new Response(null, { status: 404 });
  const asked = new URL(request.url).searchParams.get('name');
  try {
    const db = appDatabase();
    const next = await nextNumber(db);
    if (asked === null) return json({ next }, 'public, max-age=60, s-maxage=300, stale-while-revalidate=300');
    const name = asked.slice(0, 40);
    if (!isDeskName(name)) return json({ name, state: 'INVALID', suggestion: null, next }, 'public, max-age=60, s-maxage=300');
    await hitRateLimit(db, { bucket: 'desk_name_ip', subject: await callerIpHash(), limit: PER_ADDRESS, windowSeconds: WINDOW_SECONDS });
    await hitRateLimit(db, { bucket: 'desk_name_all', subject: 'all', limit: FROM_EVERYONE, windowSeconds: WINDOW_SECONDS });
    const state = await deskNameState(db, name);
    let suggestion: string | null = null;
    if (state === 'TAKEN' || state === 'RESERVED') {
      for (const word of ALTERNATIVES) {
        const candidate = `${name}-${word}`;
        if (name.endsWith(`-${word}`) || !isDeskName(candidate)) continue;
        if ((await deskNameState(db, candidate)) === 'FREE') {
          suggestion = candidate;
          break;
        }
      }
    }
    return json({ name, state, suggestion, next }, 'public, max-age=0, s-maxage=30');
  } catch (e) {
    if (isDomainError(e, 'RATE_LIMITED')) {
      return json({ name: asked, state: null, suggestion: null, next: nextKept?.value ?? null }, 'no-store', 429, { 'retry-after': String(WINDOW_SECONDS) });
    }
    return json({ name: asked, state: null, suggestion: null, next: null }, 'no-store', 503);
  }
}
