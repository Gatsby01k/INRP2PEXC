import { describe, expect, it } from 'vitest';
import type { ClientDestinations } from '@inrp2p/portal';
import type { TraderHome } from '@inrp2p/traders';
import { dealAt, mostOf, outside, plain, sizesWithin } from '../src/app/(client)/desks/_ui/deal.ts';
import { pressed } from '../src/app/(client)/exchange/figures.ts';
import { placesOf } from '../src/app/(client)/exchange/places.ts';
import { typedAmount, typedRate } from '../src/app/(client)/traders/_ui/format.ts';
import { showStartChecklist, sidesTakingNothing } from '../src/app/(client)/traders/_ui/standing.ts';
import { frameOf } from '../src/components/window/frame.ts';
import { monthName, monthOf } from '../src/i18n/clock.ts';

/** What the pages of the window (DECISIONS D-47) work out for themselves: figures on slips, the colour of a window, the words of a wall. */

describe('a deal at a trader’s rate, before it is asked for', () => {
  it('comes to what the price will say, whichever figure was typed', () => {
    expect(dealAt('SELL_USDT', 'BASE', '1000', '102.550000')).toEqual({ usdt: '1000.000000', inr: '102550.00' });
    expect(dealAt('BUY_USDT', 'BASE', '1000.', '105.200000')).toEqual({ usdt: '1000.000000', inr: '105200.00' });
    const back = dealAt('SELL_USDT', 'QUOTE', '102550', '102.550000');
    expect(back).toMatchObject({ inr: '102550.00' });
    expect(Number((back as { usdt: string }).usdt)).toBeCloseTo(1000, 2);
  });
  it('is nothing for nothing typed, and says when it is too small to be a deal', () => {
    for (const typed of ['', '0', '0.', '0.00']) expect(dealAt('SELL_USDT', 'BASE', typed, '102.55')).toBeNull();
    expect(dealAt('SELL_USDT', 'BASE', '0.000001', '102.55')).toBe('tiny');
  });
  it('keeps to what this trader takes, and to its own limit for this client', () => {
    expect([outside('99.99', '100', '5000'), outside('100', '100', '5000'), outside('5000', '100', '5000'), outside('5000.000001', '100', '5000')]).toEqual(['small', null, null, 'large']);
    expect([mostOf('5000', null), mostOf('5000', '1500'), mostOf('5000', '9000')]).toEqual(['5000', '1500', '5000']);
  });
  it('offers at most four sizes to start from, all of them ones it takes', () => {
    expect(sizesWithin('100', '1000')).toEqual(['100', '200', '500', '1000']);
    const wide = sizesWithin('10', '50000');
    expect(wide).toHaveLength(4);
    expect([wide[0], wide[3]]).toEqual(['50', '50000']);
    expect(sizesWithin('60', '90')).toEqual([]);
  });
  it('writes an amount as a person types it', () => {
    expect(['101800.00', '1000.000000', '0.50', '7'].map(plain)).toEqual(['101800', '1000', '0.5', '7']);
  });
});

describe('the window’s own number keys', () => {
  it('go on with the figure being written, and start the other afresh', () => {
    expect(pressed('BASE', '10', true, '0')).toBe('100');
    expect(pressed('QUOTE', '10', false, '5')).toBe('5');
    expect(pressed('BASE', '0', true, '7')).toBe('7');
  });
  it('take no more decimals than the money has', () => {
    expect(pressed('QUOTE', '10.55', true, '1')).toBeNull();
    expect(pressed('BASE', '10.55', true, '1')).toBe('10.551');
  });
});

describe('where the money goes, as a slip prints it', () => {
  const own = {
    banks: [{ id: 'b', bankName: 'HDFC Bank', last4: '8219', holderName: 'Asha Verma', ifsc: 'HDFC0001234' }],
    wallets: [{ id: 'w', address: 'TTPejmaNeRJ6wGx8Aq1ikJoXUXBMxdPnDk', label: 'Main', purpose: 'PAYOUT' }, { id: 's', address: 'TQMCoGnmTnoZGHDJYBqL5Y6oVTxaTosdD1', label: 'Old', purpose: 'SOURCE' }],
    upiIds: [{ id: 'u', status: 'ACTIVE', vpa: 'asha@okhdfc', verifiedName: 'ASHA V', holderName: 'Asha Verma' }, { id: 'x', status: 'PENDING_REVIEW', vpa: 'new@okhdfc', verifiedName: null, holderName: 'Asha Verma' }],
  } as unknown as ClientDestinations;
  it('a bank by its last digits, a wallet by its two ends; a wallet only sent from is not one to be paid to', () => {
    const p = placesOf(own);
    expect(p.banks.map((b) => b.name)).toEqual(['HDFC Bank ••8219']);
    expect(p.wallets.map((w) => w.id)).toEqual(['w']);
    expect(p.wallets[0]!.name).toMatch(/^TTPejm.*xdPnDk$/);
  });
  it('a buyer pays from its bank or a UPI ID that is live', () => {
    expect(placesOf(own).payFrom.map((x) => x.name)).toEqual(['HDFC Bank ••8219', 'asha@okhdfc']);
  });
});

describe('a trader’s own window', () => {
  it('has the colour of its number, and INRP2P’s until it has one', () => {
    expect([null, 1, 2, 3, 4, 5].map(frameOf)).toEqual(['orange', 'blue', 'amber', 'pink', 'green', 'blue']);
  });
  it('shows a saved figure in its field as it was typed', () => {
    expect(['100.000000', '0.500000', '1500', null].map(typedAmount)).toEqual(['100', '0.5', '1500', '']);
    expect(['104.800000', '104.812500', '105', null].map(typedRate)).toEqual(['104.80', '104.8125', '105', '']);
  });

  const side = (s: string, issues: string[] = [], over: object = {}) => ({ side: s, issues, status: 'ACTIVE', rateBasis: 'FIXED', rate: '104.80', minOrder: '1', maxOrder: '2', ...over });
  const home = (over: object): TraderHome =>
    ({ state: 'APPROVED', available: true, issues: [], reserve: { required: '500', shortfall: '0', balance: '500' }, earnings: null, blocks: [side('BUY_USDT'), side('SELL_USDT')], ...over }) as unknown as TraderHome;

  it('says which side keeps orders away, and nothing while one of them can take an order', () => {
    expect(sidesTakingNothing(home({}))).toBeNull();
    expect(sidesTakingNothing(home({ blocks: [side('BUY_USDT', ['NO_CAPACITY']), side('SELL_USDT')] }))).toBeNull();
    expect(sidesTakingNothing(home({ blocks: [side('BUY_USDT', ['NO_CAPACITY']), side('SELL_USDT', ['BLOCK_PAUSED'])] }))).toBe('Buying has nothing left, selling is paused');
    // The market’s own rate is not the trader’s to fix.
    expect(sidesTakingNothing(home({ blocks: [side('BUY_USDT', ['NO_RATE'], { rateBasis: 'MARKET' }), side('SELL_USDT', ['NO_LIMITS'])] }))).toBe('Selling has no order size');
    expect(sidesTakingNothing(home({ available: false, blocks: [side('BUY_USDT', ['NO_CAPACITY'])] }))).toBeNull();
  });
  it('shows the way to a first order until there has been one', () => {
    expect(showStartChecklist(home({ state: 'UNDER_REVIEW' }))).toBe(true);
    expect(showStartChecklist(home({}))).toBe(false);
    expect(showStartChecklist(home({ available: false }))).toBe(true);
    expect(showStartChecklist(home({ available: false, earnings: { completedOrders: 3 } }))).toBe(false);
    expect(showStartChecklist(home({ state: 'PAUSED', available: false }))).toBe(false);
  });
});

describe('the months of a passbook', () => {
  it('are India’s: half past midnight on the first is already the new month there', () => {
    expect([monthOf('2026-11-30T18:29:59.000Z'), monthOf('2026-11-30T18:30:00.000Z')]).toEqual(['2026-11', '2026-12']);
  });
  it('carry the year only when it is another one', () => {
    expect([monthName('2026-12', 'en', '2026'), monthName('2025-12', 'en', '2026'), monthName('2026-12', 'hi', '2026')]).toEqual(['December', 'December 2025', 'दिसंबर']);
  });
});
