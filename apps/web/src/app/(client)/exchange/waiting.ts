import type { ExchangeView } from '@inrp2p/portal';

type Request = NonNullable<ExchangeView['request']>;

/** How long it has been looking: "0:42", "12:05", then "1 h 12 min". */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The search as its chip says it: "Searching · 0:42" — or that prices are paused for a moment. */
export function searchingChip(request: Request, now: number): string {
  const since = Date.parse(request.waiting?.since ?? request.createdAt);
  return `${request.waiting?.on === 'MARKET' ? 'Prices paused' : 'Searching'} · ${elapsed(now - since)}`;
}

/**
 * ADR 0033: what leads a waiting request's stage, one thing at a time — a meeting this request is in; then a pause after
 * it missed one; then another client's price, ready to meet or close by, and the deal half way to it when there is one
 * (the addendum: the middle leads, and the other's whole price is the second move). Last, ADR 0032: a part of the amount
 * a trader holds ready now (`readyNow`, in USDT) — less than asked, so asking for it is priced at once.
 *
 * `actionable` names what in the book the client can act on now, when there is something. The robot reads it out the
 * moment it appears, and a game played meanwhile makes way for it (`arrivalOf`).
 */
export function waitingLead(request: Request) {
  const peer = request.peer;
  const meeting = peer?.meeting && peer.meeting.status === 'WAITING_MAKER' ? peer.meeting : null;
  const paused = !meeting && (peer?.paused ?? false);
  const offer = !meeting && !paused ? (peer?.offer ?? null) : null;
  const ready = offer?.kind === 'READY' ? offer : null;
  const near = offer?.kind === 'NEAR' ? offer : null;
  const middle = near?.middle ?? null;
  const actionable = meeting?.role === 'MAKER' ? `maker:${meeting.ref}` : ready ? `ready:${ready.rate}` : middle ? `middle:${middle.rate}` : near ? `near:${near.rate}` : null;
  const wait = request.waiting;
  const part = wait?.on !== 'MARKET' && !meeting && !ready && request.currency === 'USDT' ? (wait?.readyNowUsdt ?? null) : null;
  const readyNow = part && Number(part) < Number(request.amount) ? part : null;
  return { meeting, paused, ready, near, middle, actionable, readyNow };
}

/**
 * The wait as a game played over it shows it (`_play/SuperOver`): its line at the top — the stage's own chip, or whom the
 * client waits for once it has said yes — and Bhai's word on what will stop the game. `chip` is null once the request no
 * longer waits: a price is then being put together, and that is what comes next.
 */
export function playNote(request: Request | null, now: number): { readonly chip: string | null; readonly promise: string } {
  if (!request || request.status !== 'OPEN' || request.waitingUntil === null) return { chip: null, promise: 'The moment your price comes, the game stops.' };
  const other = request.direction === 'SELL_USDT' ? 'buyer' : 'seller';
  if (waitingLead(request).meeting?.role === 'TAKER') return { chip: `Waiting for the ${other}`, promise: `The moment the ${other} says yes, the game stops.` };
  const chip = searchingChip(request, now);
  if (request.waiting?.on === 'MARKET') return { chip, promise: 'I keep watching. The moment your price comes, the game stops.' };
  return { chip, promise: `I keep looking. The moment a ${other} comes, the game stops.` };
}

/** What came for a client who plays while its request waits, as the game says it (`_play/SuperOver`). */
export interface WaitArrival {
  /** Names what came, so it is said once however often the page looks again. */
  readonly key: string;
  /** The LED board's wording, widest first: it takes the first it has room for. */
  readonly board: readonly string[];
  readonly title: string;
  /** The one button, in the client's words. */
  readonly move: string;
  /** The deal's own page, when that is where the button goes; otherwise it goes back to this page. */
  readonly href: string | null;
}

/**
 * A game on the waiting stage has one duty: never to cost the client the deal it came for. This is everything the game
 * stops for, in the order the page itself leads with it — a firm price; the deal itself; another client to act on; a part
 * of the amount a trader holds ready. And the end of the search, because a game that says "I keep looking" must not go
 * on once nobody is. Null while the search goes on with nothing to decide, and while a price is being put together.
 */
export function arrivalOf(view: ExchangeView, quoteLive: boolean): WaitArrival | null {
  const { quote, request } = view;
  if (quote && quoteLive) return { key: `quote:${quote.ref}`, board: ['PRICE IS HERE'], title: 'Your price is here', move: 'See the price', href: null };
  if (view.makerDealRef) return { key: `deal:${view.makerDealRef}`, board: ['DEAL IS ON'], title: 'Your deal has started', move: 'Open the deal', href: `/deals/${encodeURIComponent(view.makerDealRef)}` };
  if (view.openTradeRef) return { key: `trade:${view.openTradeRef}`, board: ['DEAL IS ON'], title: 'Your deal has started', move: 'Open the deal', href: `/trades/${encodeURIComponent(view.openTradeRef)}` };
  if (!request || (request.status !== 'OPEN' && request.status !== 'QUOTED')) return { key: 'over', board: ['SEARCH ENDED'], title: 'The search has ended', move: 'Back to my request', href: null };
  if (request.status !== 'OPEN' || request.waitingUntil === null) return null;
  const { meeting, paused, ready, actionable, readyNow } = waitingLead(request);
  const other = request.direction === 'SELL_USDT' ? 'buyer' : 'seller';
  if (actionable) {
    const here = [`${other} IS HERE`, `${other} HERE`];
    if (meeting) return { key: actionable, board: here, title: meeting.halfway ? `A ${other} meets you in the middle` : `A ${other} took your price`, move: 'Go to the deal', href: null };
    if (ready) return { key: actionable, board: here, title: `A ${other} is ready`, move: 'See the price', href: null };
    return { key: actionable, board: [`${other} IS CLOSE`, `${other} CLOSE`], title: `A ${other} is close to your price`, move: 'Have a look', href: null };
  }
  if (readyNow && !paused) return { key: `now:${readyNow}`, board: ['TRADER READY'], title: 'A trader can take part of it now', move: 'Have a look', href: null };
  return null;
}
