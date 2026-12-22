import Link from 'next/link';
import { PRIZE_DAYS, prizeOn } from '@inrp2p/robot/prize';
import { dayLabel, dayOf } from '@inrp2p/robot/super-over';
import { CRICKET, fill } from '../../../../content/cricket.ts';
import { GAME_PAGE_PATH } from '../../../../content/site.ts';
import { pageNow } from '../../../../server/page-now.ts';
import w from '../../../../components/window/window.module.css';
import g from '../guide/guide.module.css';

/**
 * On the slip of a guide about the game (ADR 0051), in place of the exchange's keys: the way into the game, the guide to
 * selling USDT in the same language, and the next prize day — read from the prize list, so the page never names a day or
 * a sum the game does not have.
 */
export function GameActions({ lang }: { readonly lang?: 'hi-Latn' | undefined }) {
  const l = lang ?? 'en';
  const today = dayOf(pageNow());
  const next = PRIZE_DAYS.map((p) => p.day).filter((day) => day >= today).sort()[0];
  const prize = next ? prizeOn(next) : null;
  return (
    <>
      <div className={g.keys}>
        <Link className={`${w.key} ${g.bat}`} href={GAME_PAGE_PATH} prefetch={false}>
          {CRICKET.guide.play[l]}
        </Link>
        <Link className={w.key} data-tone="paper" data-size="md" href={l === 'hi-Latn' ? '/usdt-kaise-beche' : '/sell-usdt-in-india'} prefetch={false}>
          {CRICKET.guide.sell[l]}
        </Link>
      </div>
      <p className={g.fine}>{CRICKET.guide.note[l]}</p>
      {prize ? (
        <p className={g.prize} data-testid="next-prize">
          <span>{CRICKET.guide.nextPrize[l]}</span>
          <b>{dayLabel(prize.day)}</b>
          <span>{fill(CRICKET.guide.share[l], { places: prize.places, usdt: prize.usdt })}</span>
        </p>
      ) : null}
    </>
  );
}
