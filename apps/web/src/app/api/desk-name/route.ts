import { headers } from 'next/headers';
import { deskNameState, nextDeskNumber } from '@inrp2p/traders';
import { isDeskName } from '../../../components/desk-name.ts';
import { appDatabase } from '../../../server/database.ts';
import { getRuntime } from '../../../server/runtime.ts';
import { surfaceForHost } from '../../../server/surface.ts';

export const dynamic = 'force-dynamic';

const json = (body: unknown, cache: string, status = 200) => Response.json(body, { status, headers: { 'cache-control': cache } });

/** Names to offer when the one asked for is gone: the same name, said as a desk would say it. */
const ALTERNATIVES = ['otc', 'desk', 'exchange'] as const;

/**
 * Whether an address is free for a desk (ADR 0052) — what the claim field on the trader page asks while a visitor types
 * the name their clients know them by — and the number the next desk to go live will be given. On the public host only.
 *
 * It says nothing a visitor could not learn by opening `inrp2p.com/<name>`, holds nothing, and writes nothing: the name
 * becomes a desk's when the desk is opened, by the rule `desk.open` applies. The edge keeps an answer for half a minute,
 * so a crowd typing the same name is one read; without a name the answer is the number alone, kept for five minutes.
 */
export async function GET(request: Request) {
  if (surfaceForHost((await headers()).get('host'), getRuntime().hosts) !== 'PUBLIC') return new Response(null, { status: 404 });
  const asked = new URL(request.url).searchParams.get('name');
  try {
    const db = appDatabase();
    const next = await nextDeskNumber(db);
    if (asked === null) return json({ next }, 'public, max-age=60, s-maxage=300, stale-while-revalidate=300');
    const name = asked.slice(0, 40);
    // The number rides on every answer, so none is kept longer than the number alone.
    if (!isDeskName(name)) return json({ name, state: 'INVALID', suggestion: null, next }, 'public, max-age=60, s-maxage=300');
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
  } catch {
    return json({ name: asked, state: null, suggestion: null, next: null }, 'no-store', 503);
  }
}
