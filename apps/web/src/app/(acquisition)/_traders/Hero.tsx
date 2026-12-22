import { Tick } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import { OWN_DESK, TRADER_TERMS, withTerms } from '../../../content/site.ts';
import { TRADERS_PAGE } from '../../../content/traders.ts';
import { SEGMENTS, type Segment } from '../../../server/acquisition.ts';
import { TelegramGlyph } from './glyphs.tsx';
import { MarketSlip } from './MarketSlip.tsx';
import { NameWindow } from './NameWindow.tsx';
import s from './hero.module.css';

/**
 * The first screen — what a stranger from a Telegram post must get before they scroll: what this is (a USDT window of
 * their own, with their name on it), the money (their margin, INRP2P's fee), and the one thing to do.
 *
 * The words for each kind of trader are all in the markup; the switch shows one side's (the island does the switching, and
 * without it the side the address named is the one shown). The headline is the same for all three and is the page's
 * largest paint, so nothing about it waits for a script or an animation.
 */
export function Hero({ segment, entryHref, ceoHref, host, open = false }: { segment: Segment; entryHref: string; ceoHref: string; host: string; open?: boolean }) {
  // ADR 0040: with no reserve to start, the first of the three assurances under the way in is that.
  const hero = open ? { ...TRADERS_PAGE.hero, assurances: TRADERS_PAGE.open.assurances } : TRADERS_PAGE.hero;
  const { headline } = OWN_DESK;
  return (
    <section className={s.hero} aria-labelledby="traders-title">
      <div className={s.head}>
        <p className={s.eyebrow}>{hero.eyebrow}</p>
        <h1 id="traders-title" className={s.title}>
          <span className={s.lead}>{hero.title.lead}</span> <span className={s.accent}>{hero.title.accent}</span>
        </h1>
      </div>

      {/* The visor wears the programme's typical margin; the paper out of Bhai's window says what it is a margin over. */}
      <NameWindow copy={hero.claim} host={host} visor={`+${TRADER_TERMS.margin.typical}%`}>
        <div className={s.actions} id="hero-actions">
          <a className={w.key} data-tone="black" href={entryHref} data-cta="hero">
            {hero.cta}
          </a>
          <a className={s.ceo} href={ceoHref} target="_blank" rel="noopener" data-contact="ceo_hero">
            <TelegramGlyph className={s.telegram} size={22} />
            {hero.ceo}
          </a>
        </div>
      </NameWindow>
      <ul className={s.assure}>
        {hero.assurances.map((a) => (
          <li key={a}>
            <Tick />
            {a}
          </li>
        ))}
      </ul>

      <p className={s.earn}>
        <span>{headline.lead}</span> <b className={w.wide}>{withTerms(headline.figure)}</b> <span>{headline.tail}</span>
      </p>

      <div className={s.choice}>
        <div className={s.switch} role="radiogroup" aria-label={hero.switchLabel} data-segment-switch="">
          {SEGMENTS.map((seg) => (
            <button key={seg} type="button" role="radio" aria-checked={seg === segment} tabIndex={seg === segment ? 0 : -1} className={s.option} data-segment={seg}>
              {hero.segments[seg].tab}
            </button>
          ))}
        </div>
        {SEGMENTS.map((seg) => (
          <p key={seg} className={s.lede} data-seg={seg} aria-live="polite">
            {withTerms(hero.segments[seg].lede)}
          </p>
        ))}
      </div>

      <MarketSlip copy={hero.board} />
    </section>
  );
}
