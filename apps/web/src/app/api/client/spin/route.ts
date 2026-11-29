import { NextResponse } from 'next/server';
import { requireClientSession } from '@inrp2p/identity';
import { spinState } from '@inrp2p/robot';
import { getRuntime } from '../../../../server/runtime.ts';
import { authErrorResponse } from '../../../../server/http.ts';

export const dynamic = 'force-dynamic';

/**
 * Bhai Pot for the signed-in person (ADR 0037): whether it is on, their spins, coins, the pot, the prizes and the odds —
 * and, with `?trade=IX-…`, whether that deal's spin is ready or what it paid. Read after the page has drawn.
 */
export async function GET(request: Request) {
  const rt = getRuntime();
  try {
    const actor = await requireClientSession(rt.clientAuth, rt.appDb, request.headers);
    const trade = new URL(request.url).searchParams.get('trade');
    const tradeRef = trade && /^[A-Z]{1,4}-[0-9A-Z-]{1,30}$/.test(trade) ? trade : undefined;
    const state = await spinState(rt.appDb, actor.userId, tradeRef ? { tradeRef } : {});
    return NextResponse.json({ state }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return authErrorResponse(err);
  }
}
