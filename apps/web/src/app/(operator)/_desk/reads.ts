import 'server-only';
import { cache } from 'react';
import { deskBadges, deskNow, deskQueue } from '@inrp2p/desk';
import { deskPeerBook } from '@inrp2p/quotes';
import { payoutsHeld } from '@inrp2p/trades';
import type { OperatorContext } from '../../../server/operator.ts';

/**
 * Reads the shell and a page both need, once per request. The layout counts the queue for the navigation and the
 * Desk lists it; both show the business clock. On a full load or a refresh the layout and the page render in the same
 * request, and these were read twice. `ctx` is itself one object per request (`operatorContext` is cached), so the
 * key is the request: nothing read for one request is ever served to another.
 */
export const queueOf = cache((ctx: OperatorContext) => deskQueue(ctx.db, ctx.access, { limitPerGroup: 50 }));

export const nowOf = cache((ctx: OperatorContext) => deskNow(ctx.db));

/** ADR 0033: where each waiting request stands in the clients' book — the gap to the other side, or the price they meet at. */
export const peerBookOf = cache((ctx: OperatorContext) => deskPeerBook(ctx.db));

/** Whether outgoing payments are held: the shell says so on every page, and Today's switchboard shows it as a switch. */
export const holdOf = cache((ctx: OperatorContext) => payoutsHeld(ctx.db));

/** The navigation's counts, which the Pult's list of what waits reads as well (ADR 0045). */
export const badgesOf = cache((ctx: OperatorContext) => deskBadges(ctx.db));
