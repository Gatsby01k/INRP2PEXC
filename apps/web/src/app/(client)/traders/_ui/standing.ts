import type { TraderHome } from '@inrp2p/traders';
import { isZero } from './format.ts';
import { startTerms } from './levels.ts';

/** What still stands between this trader and its first order, read from the projection alone. */
export function startProgress(home: TraderHome) {
  const working = home.state === 'APPROVED' || home.state === 'PAUSED';
  const r = home.reserve;
  // ADR 0040: a trader approved with no reserve to hold, or an applicant under a programme that asks for none, has no
  // reserve step at all — its limit is the level's own, and a reserve is only a way to more.
  const reserveDue = working ? !(r !== null && r.required !== null && isZero(r.required)) : !startTerms(home).noReserve;
  const required = r?.required && /[1-9]/.test(r.required) ? r.required : home.programmeReserve;
  // Under review the projection says what is left to send; once working, the reserve's own shortfall does.
  const reserveIn = working
    ? r !== null && r.required !== null && !/[1-9]/.test(r.shortfall)
    : home.review !== null && home.review.reserveToSend !== null && !/[1-9]/.test(home.review.reserveToSend);
  const toSend = working ? (r && /[1-9]/.test(r.shortfall) ? r.shortfall : required) : (home.review?.reserveToSend ?? required);
  const pricesSet = working && home.blocks.length > 0 && home.blocks.every((b) => b.status === 'ACTIVE' && (b.rateBasis === 'MARKET' || b.rate !== null) && b.minOrder !== null && b.maxOrder !== null);
  return { working, reserveDue, required, reserveIn: reserveDue ? reserveIn : true, toSend, pricesSet, online: working && home.available };
}

export type StepState = 'done' | 'now' | 'next';

/**
 * Where each of the four steps to a first order stands: the application, the reserve, the prices, going online. A step is
 * offered only when it can be done: a window without its reserve or its prices is refused, so it waits for them.
 */
export function startStates(p: Pick<ReturnType<typeof startProgress>, 'working' | 'reserveDue' | 'reserveIn' | 'pricesSet' | 'online'>): readonly [StepState, StepState, StepState, StepState] {
  return [
    // The application is the trader's to send, and it is sent: what follows is INRP2P's review, said beside it. With no
    // reserve to send (ADR 0040) the review itself is what is happening now.
    p.working || p.reserveDue ? 'done' : 'now',
    p.reserveIn ? 'done' : 'now',
    p.pricesSet ? 'done' : p.working && p.reserveIn ? 'now' : 'next',
    p.online ? 'done' : p.pricesSet && p.reserveIn ? 'now' : 'next',
  ];
}

/**
 * Whether the checklist still has something to say: under review, or approved and not yet taking orders. A trader that has
 * completed one knows the way: when it closes its window, or INRP2P pauses it, the wall and the notice say so.
 */
export function showStartChecklist(home: TraderHome): boolean {
  if (home.state === 'UNDER_REVIEW') return true;
  if (home.state === 'PAUSED' || (home.earnings?.completedOrders ?? 0) > 0) return false;
  const p = startProgress(home);
  return p.working && !(p.pricesSet && p.online);
}

/** Whether an order can reach this window at all: its reserve is whole and a side of it has a price. */
export function ready(home: TraderHome): { readonly reserve: boolean; readonly price: boolean } {
  return {
    reserve: startProgress(home).reserveIn,
    price: home.blocks.some((b) => b.status === 'ACTIVE' && (b.rateBasis === 'MARKET' || b.rate !== null) && b.minOrder !== null && b.maxOrder !== null),
  };
}

/**
 * The window's switch. It is there once there is a window to open, and as long as it is on: being on is what keeps the
 * reserve locked, so it can be switched off whatever else is wrong. On, the window is still not `open` while something
 * keeps every order from it.
 */
export function switchOf(home: TraderHome): { readonly shown: boolean; readonly on: boolean; readonly open: boolean } {
  const paused = home.state === 'PAUSED';
  const on = home.available && !paused;
  const { reserve, price } = ready(home);
  const can = reserve && price;
  return { shown: can || on || paused, on, open: on && can && home.issues.length === 0 };
}

const SIDE_STOPPED: Record<string, string> = {
  BLOCK_PAUSED: 'is paused',
  NO_RATE: 'has no price',
  NO_LIMITS: 'has no order size',
  NO_CAPACITY: 'has nothing left',
};

/**
 * Why a trader whose window is open gets no orders although nothing is wrong with its account: each of its sides, and what
 * stops it, for the wall to say.
 * Null when it is offline, something about the account already says why, or at least one side can take an order. A market
 * rate that is only waiting for the market is not the trader's to fix, and is said on the side itself.
 */
export function sidesTakingNothing(home: TraderHome): string | null {
  if (!home.available || home.state !== 'APPROVED' || home.issues.length > 0 || home.blocks.length === 0) return null;
  if (home.blocks.some((b) => b.issues.length === 0)) return null;
  const said = home.blocks
    .filter((b) => !(b.issues[0] === 'NO_RATE' && b.rateBasis === 'MARKET'))
    .map((b, i) => `${b.side === 'BUY_USDT' ? (i ? 'buying' : 'Buying') : i ? 'selling' : 'Selling'} ${SIDE_STOPPED[b.issues[0]!] ?? 'takes no orders'}`);
  return said.length > 0 ? said.join(', ') : null;
}
