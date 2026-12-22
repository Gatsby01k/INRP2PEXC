import { describe, expect, it } from 'vitest';
import type { ClientDestinations } from '@inrp2p/portal';
import type { DeskPriceView } from '@inrp2p/traders';
import { pageNow } from '../src/app/(client)/desk/_ui/page-now.ts';
import { placesOf } from '../src/app/(client)/exchange/places.ts';
import { landingOf, placeOf } from '../src/app/(client)/exchange/print.ts';

/**
 * Where a deal's money lands (DECISIONS D-47). A held price names it masked, as every client projection does; the page has
 * to know which of the person's own places that is, as asking for the same price again must pay into the same one.
 */
const bank = (id: string, bankName: string, last4: string) => ({ id, bankName, last4, holderName: 'Asha Rao', ifsc: 'HDFC0001234', status: 'ACTIVE' });
const wallet = (id: string, address: string, purpose: 'DESTINATION' | 'SOURCE' | 'BOTH' = 'BOTH') => ({ id, address, label: id, purpose, status: 'ACTIVE' });
const own = {
  banks: [bank('hdfc', 'HDFC Bank', '8219'), bank('icici', 'ICICI Bank', '4410')],
  wallets: [wallet('first', 'TXa1111111111111111111111111111abcd'), wallet('second', 'TYb2222222222222222222222222222abcd'), wallet('sends', 'TZc3333333333333333333333333333wxyz', 'SOURCE')],
  upiIds: [],
} as unknown as ClientDestinations;

describe('where a held price pays', () => {
  it('is the very account the price was asked for, not the first on file', () => {
    expect(landingOf('ICICI Bank •••• 4410', own)).toEqual({ id: 'icici', name: 'ICICI Bank ••4410' });
    expect(landingOf('TRC20 · TYb…abcd', own)).toEqual({ id: 'second', name: 'TYb2…abcd' });
    expect(landingOf('TRC20 · TXa…abcd', own).id).toBe('first');
  });

  it('is one of the places the slip offers, whatever way either prints it', () => {
    const { banks, wallets } = placesOf(own);
    expect(banks.map((b) => b.id)).toContain(landingOf('ICICI Bank •••• 4410', own).id);
    expect(wallets.find((v) => v.id === landingOf('TRC20 · TYb…abcd', own).id)?.name).toBe('TYb222…22abcd');
  });

  it('is said as it was masked, and offered to nobody, once it is on file no more', () => {
    expect(landingOf('Axis Bank •••• 7001', own)).toEqual({ id: null, name: 'Axis Bank ••7001' });
    expect(landingOf('TRC20 · TQq…0000', own)).toEqual({ id: null, name: 'TQq…0000' });
    expect(placeOf('HDFC Bank •••• 8219', own)).toBe('HDFC Bank ••8219');
  });
});

describe('what whoever opens a desk’s address finds', () => {
  const price = (over: Partial<DeskPriceView> = {}) => ({ offered: true, rate: '102.500000', ...over }) as DeskPriceView;
  const none = { SELL_USDT: null, BUY_USDT: null };
  const priced = { SELL_USDT: price(), BUY_USDT: null };

  it('is nothing for a draft, and nothing while INRP2P has hidden it', () => {
    expect(pageNow({ status: 'DRAFT', pageHiddenReason: null }, none)).toEqual({ up: false, says: 'Nobody sees it until you take your desk live.' });
    expect(pageNow({ status: 'LIVE', pageHiddenReason: 'The name is another bank’s.' }, priced).up).toBe(false);
  });

  it('is a page that takes no deals for a desk that is paused or suspended, and one with no price when none is offered', () => {
    for (const status of ['PAUSED', 'SUSPENDED'] as const) expect(pageNow({ status, pageHiddenReason: null }, priced)).toEqual({ up: true, says: 'Clients can open it. It says you take no deals now.' });
    for (const prices of [none, { SELL_USDT: price({ offered: false }), BUY_USDT: price({ rate: null }) }]) {
      expect(pageNow({ status: 'LIVE', pageHiddenReason: null }, prices)).toEqual({ up: true, says: 'Clients can open it. It has no price of yours now.' });
    }
  });

  it('is the desk’s price at once when it has one', () => {
    expect(pageNow({ status: 'LIVE', pageHiddenReason: null }, priced).says).toContain('gets your price at once');
  });
});
