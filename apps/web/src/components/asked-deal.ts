import type { Direction } from '@inrp2p/kernel';

/**
 * The deal somebody has asked for and not been given a price on yet: how much, which way, and — when they said so — their
 * own price. It is written on a slip of the public site, or made out of a message by Bhai, and it travels in the address of
 * the Exchange (`/exchange?direction=sell&amount=500`).
 *
 * It goes with the person all the way to the price. Whoever stands on that way reads it here — the gate that sends them to
 * sign in, the entrance, the page that opens their account, the Exchange's own slip — and whoever sends them off again
 * writes it here, so nobody is asked twice what they have already said (DECISIONS D-52).
 *
 * Only well-formed values are read; anything else is left out rather than guessed at. An address written from what was
 * read therefore holds nothing a link could have added to it.
 */
export interface AskedDeal {
  readonly direction: Direction;
  /** As it was typed: digits and one point, in USDT — or in rupees when `inr` is set (ADR 0054). */
  readonly amount?: string;
  readonly inr?: true;
  /** The price of one USDT the person named, in rupees (ADR 0054). */
  readonly rate?: string;
}

/** Where a deal is asked for. */
export const EXCHANGE_PATH = '/exchange';

const USDT = /^\d{1,15}(\.\d{1,6})?$/;
const INR = /^\d{1,13}(\.\d{1,2})?$/;
/** To the four places a person's own price may have on the slip (`exchange/SellForm.tsx`). */
const RATE = /^\d{2,3}(\.\d{1,4})?$/;
/** A request of the client's own, by its reference: "the same again" (ADR 0033). Whose it is, the page checks. */
const REQUEST = /^[A-Z]{1,4}-[0-9A-Z-]{1,30}$/;

/** One value by its name; undefined when it is absent or said more than once. */
type Read = (name: string) => string | undefined;

const fromSearch = (search: URLSearchParams): Read => (name) => {
  const all = search.getAll(name);
  return all.length === 1 ? all[0] : undefined;
};

/** A page's own parameters, as Next hands them over. */
export type PageParams = Readonly<Record<string, string | string[] | undefined>>;
const fromParams = (params: PageParams): Read => (name) => {
  const value = params[name];
  return typeof value === 'string' ? value : undefined;
};

function read(value: Read): AskedDeal | null {
  const way = value('direction');
  const direction: Direction | null = way === 'buy' ? 'BUY_USDT' : way === 'sell' ? 'SELL_USDT' : null;
  const inr = value('in') === 'inr';
  const typed = value('amount');
  const amount = typed !== undefined && (inr ? INR : USDT).test(typed) && /[1-9]/.test(typed) ? typed : undefined;
  if (!direction && amount === undefined) return null;
  const rate = value('rate');
  return {
    direction: direction ?? 'SELL_USDT',
    ...(amount === undefined ? {} : { amount, ...(inr ? { inr: true as const } : {}) }),
    ...(rate !== undefined && RATE.test(rate) ? { rate } : {}),
  };
}

/** The deal in the parameters of the Exchange's page, or null when they name none. */
export const askedDeal = (params: PageParams): AskedDeal | null => read(fromParams(params));

/** The client's own request to be written again, by its reference, or null (ADR 0033 "Keep looking"). */
export function askedAgain(params: PageParams): string | null {
  const ref = fromParams(params)('again');
  return ref !== undefined && REQUEST.test(ref) ? ref : null;
}

/** The address of the Exchange with this deal on its slip. What is not a whole value yet ("12.") is left as it reads, or out. */
export function dealPath({ direction, amount = '', inr = false, rate = '' }: { direction: Direction; amount?: string | undefined; inr?: boolean | undefined; rate?: string | undefined }): string {
  const to = new URLSearchParams({ direction: direction === 'SELL_USDT' ? 'sell' : 'buy' });
  const whole = amount.replace(/\.$/, '');
  if ((inr ? INR : USDT).test(whole) && /[1-9]/.test(whole)) {
    to.set('amount', whole);
    if (inr) to.set('in', 'inr');
  }
  const price = rate.replace(/\.$/, '');
  if (RATE.test(price)) to.set('rate', price);
  return `${EXCHANGE_PATH}?${to.toString()}`;
}

/**
 * What of the Exchange's address is worth coming back to after signing in: the deal on it, or the request it repeats —
 * written out anew, so nothing else in a link is kept. Null when there is neither: the Exchange itself is where signing
 * in leads anyway.
 */
export function keptExchangePath(search: URLSearchParams): string | null {
  const value = fromSearch(search);
  const own = value('own') === '1' ? '&own=1' : '';
  const again = value('again');
  if (again !== undefined && REQUEST.test(again)) return `${EXCHANGE_PATH}?again=${again}${own}`;
  const deal = read(value);
  return deal ? `${dealPath(deal)}${own}` : null;
}

/** The deal on the way back a person is given (`?next=`), or null when it leads anywhere but to one. */
export function dealOnTheWay(next: string | null | undefined): AskedDeal | null {
  if (!next?.startsWith(`${EXCHANGE_PATH}?`)) return null;
  return read(fromSearch(new URLSearchParams(next.slice(EXCHANGE_PATH.length + 1).split('#')[0])));
}
