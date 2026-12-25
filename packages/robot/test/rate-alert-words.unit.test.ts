import { describe, expect, it } from 'vitest';
import type { RateAlertAsk } from '@inrp2p/kernel';
import { type TelegramCard, boundCard, plainOfCard } from '@inrp2p/notifications';
import { rateAlertFailedCard, rateAlertKeptCard, rateDealPath, rateReachedCard, rateStoppedCard, rateThereCard } from '@inrp2p/robot';

/** What Bhai says about a rate alert (ADR 0056): the market's rate and never a price of his own, whole in every language. */
const LANGS = ['en', 'hi', 'hg'] as const;
const DIRECTIONS = ['SELL_USDT', 'BUY_USDT'] as const;
const usdt = (minor: bigint) => ({ currency: 'USDT', minor }) as const;
const inr = (minor: bigint) => ({ currency: 'INR', minor }) as const;
const ask = (over: Partial<RateAlertAsk> = {}): RateAlertAsk => ({ direction: 'SELL_USDT', priceMicro: 104_000_000n, lang: 'en', amount: usdt(500_000_000n), ...over });
const appBase = 'https://app.inrp2p.test';
/** The longest figures a link can carry: seven digits in base 36, in hundredths. */
const LONGEST = 36n ** 7n - 1n;
const AMOUNTS = [null, usdt(1n), usdt(500_000_000n), usdt(LONGEST * 10_000n), inr(1n), inr(5_000_000n), inr(LONGEST)];

const everyCard = (): [string, TelegramCard][] => LANGS.flatMap((lang) => [
  ...DIRECTIONS.flatMap((direction) => AMOUNTS.flatMap((amount): [string, TelegramCard][] => {
    const asked = ask({ lang, direction, amount, priceMicro: 1_104_500_000n });
    const name = `${lang} ${direction} ${amount ? `${amount.minor} ${amount.currency}` : 'nothing typed'}`;
    return [
      [`kept ${name}`, rateAlertKeptCard(asked, { marketMicro: 1_103_027_500n, droppedMicro: 1_103_500_000n, appBase })],
      [`there ${name}`, rateThereCard(asked, { marketMicro: 1_104_507_500n, appBase })],
      [`reached ${name}`, rateReachedCard(asked, { marketMicro: 1_104_507_500n, appBase })],
    ];
  })),
  [`stopped ${lang}`, rateStoppedCard(lang)],
  [`failed ${lang}`, rateAlertFailedCard(lang)],
]);

describe('the cards of a rate alert', () => {
  it('fit a message whole, with the longest figures, in every language', () => {
    for (const [name, card] of everyCard()) {
      const whole = { ...card, facts: card.facts?.length ? card.facts : undefined };
      expect(boundCard(card), name).toEqual(Object.fromEntries(Object.entries(whole).filter(([k, v]) => v !== undefined || k === 'headline')));
      expect(plainOfCard(card), name).not.toMatch(/undefined|null|NaN|\{|\}|…/);
    }
  });

  it('call every rate the market’s own, and promise none', () => {
    const about = { en: 'about', hi: 'लगभग', hg: 'lagbhag' };
    for (const lang of LANGS) {
      for (const direction of DIRECTIONS) {
        const asked = ask({ lang, direction });
        for (const card of [rateThereCard(asked, { marketMicro: 104_050_000n, appBase }), rateReachedCard(asked, { marketMicro: 104_050_000n, appBase })]) {
          expect(card.headline, `${lang} ${direction}`).toContain(`${about[lang]} ₹104.05`);
          expect(card.facts![0], `${lang} ${direction}`).toContain(about[lang]);
        }
        const kept = rateAlertKeptCard(asked, { marketMicro: 103_020_000n, droppedMicro: null, appBase });
        expect(kept.headline).toContain('₹104');
        expect(kept.facts!.every((f) => f.includes(about[lang])), `${lang} ${direction}`).toBe(true);
      }
    }
    // Nothing a person would have to be told off for: no guarantee, no best, no hurry.
    for (const [name, card] of everyCard()) expect(plainOfCard(card), name).not.toMatch(/guarante|best price|hurry|last chance|गारंटी|जल्दी करें|jaldi kar/i);
  });

  it('never say a rate better than it is: cut for somebody who sells, rounded up for somebody who buys', () => {
    const headline = (direction: RateAlertAsk['direction'], marketMicro: bigint) => rateReachedCard(ask({ direction }), { marketMicro, appBase }).headline;
    expect(headline('SELL_USDT', 104_059_999n)).toBe('Your price is here: 1 USDT is about ₹104.05');
    expect(headline('BUY_USDT', 103_990_001n)).toBe('Your price is here: 1 USDT is about ₹104');
    expect(headline('BUY_USDT', 103_980_000n)).toBe('Your price is here: 1 USDT is about ₹103.98');
  });

  it('say what the deal comes to as the site’s own slip rounds it', () => {
    const fact = (amount: RateAlertAsk['amount'], direction: RateAlertAsk['direction'] = 'SELL_USDT') => rateReachedCard(ask({ amount, direction }), { marketMicro: 104_050_000n, appBase }).facts;
    expect(fact(usdt(500_000_000n))).toEqual(['500 USDT is about ₹52,025']);
    expect(fact(usdt(1_250_500_000n))).toEqual(['1,250.5 USDT is about ₹1,30,115']);
    expect(fact(inr(5_000_000n), 'BUY_USDT')).toEqual(['₹50,000 is about 480.54 USDT']);
    // Next to nothing comes to nothing worth saying; nothing typed, nothing said.
    expect(fact(usdt(1n))).toEqual([]);
    expect(fact(inr(1n))).toEqual([]);
    expect(fact(null)).toEqual([]);
  });

  it('name the alert that gave way, and say nothing of today’s rate when it is not known', () => {
    const kept = rateAlertKeptCard(ask({ amount: null }), { marketMicro: null, droppedMicro: 103_500_000n, appBase });
    expect(kept.facts).toEqual([]);
    expect(kept.text).toBe('One message, once, when India’s market gets there. It is the market’s rate: I hold your exact price before you agree to anything.\nI keep 3 alerts at a time, so the one at ₹103.50 is off.');
  });

  it('open the Exchange with that deal on its slip, in the language of the person', () => {
    expect(rateDealPath(ask())).toBe('/exchange?direction=sell&amount=500');
    expect(rateDealPath(ask({ amount: usdt(1_250_500_000n), lang: 'hi' }))).toBe('/exchange?direction=sell&amount=1250.5&lang=hi');
    expect(rateDealPath(ask({ direction: 'BUY_USDT', amount: inr(5_000_000n), lang: 'hg' }))).toBe('/exchange?direction=buy&amount=50000&in=inr&lang=hg');
    expect(rateDealPath(ask({ direction: 'BUY_USDT', amount: null }))).toBe('/exchange?direction=buy');
    const key = (over: Partial<RateAlertAsk>) => rateReachedCard(ask(over), { marketMicro: 104_050_000n, appBase }).buttons!.flat()[0];
    expect(key({})).toEqual({ text: 'Sell 500 USDT', url: 'https://app.inrp2p.test/exchange?direction=sell&amount=500' });
    expect(key({ direction: 'BUY_USDT', amount: inr(5_000_000n) })).toEqual({ text: 'Buy USDT for ₹50,000', url: 'https://app.inrp2p.test/exchange?direction=buy&amount=50000&in=inr' });
    expect(key({ amount: null, lang: 'hg' })).toEqual({ text: 'USDT bechein', url: 'https://app.inrp2p.test/exchange?direction=sell&lang=hg' });
    // With no https address of the app there is no key, and the words still go.
    expect(rateReachedCard(ask(), { marketMicro: 104_050_000n, appBase: null }).buttons!.flat()).toEqual([]);
  });
});
