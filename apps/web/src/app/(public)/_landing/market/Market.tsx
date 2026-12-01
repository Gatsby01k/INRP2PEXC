import Link from 'next/link';
import { MARKET, SITE_PAGES, TELEGRAM, telegramUrl } from '../../../../content/site.ts';
import { Island } from '../../../../components/Island.tsx';
import { optic } from '../../../../components/optical.ts';
import { appOrigin } from '../../../../server/site.ts';
import { PREMIUM_PAGE_PATH } from '../../../../server/surface.ts';
import { ArrowIcon, TelegramIcon } from '../icons.tsx';
import section from '../section.module.css';
import { MarketBoard } from './MarketBoard.tsx';
import styles from './market.module.css';

/** The rate pages people search for, offered where the rate is shown. */
const RATE_PAGES: readonly string[] = ['/usdt-to-inr', '/inr-to-usdt', PREMIUM_PAGE_PATH];

/**
 * The market, right under the first screen: what a USDT is worth in rupees this minute, before the visitor has asked
 * for anything. An exchange shows its market; this one also shows what makes India's different — the premium over the
 * dollar — and each rate is a way into a request. Under them, the two things a visitor who is not ready to deal can
 * still take away: the rate on Telegram, and the rate pages.
 *
 * The heading and the words are server markup; the figures are one island (MarketBoard.tsx) on the page's shared
 * reading of the market, so the page's HTML waits for no rate and reads no database.
 */
export function Market() {
  const { eyebrow, heading, lede, telegram, guides } = MARKET;
  const channel = TELEGRAM.channels[0]!;
  const pages = RATE_PAGES.map((path) => SITE_PAGES.find((p) => p.path === path)).filter((p) => p !== undefined);
  return (
    <section id="rate" className={styles.market} aria-labelledby="market-title">
      <div className={section.inner}>
        <header className={section.head}>
          <div>
            <p className={section.eyebrow}>
              <span className={section.index}>01</span>
              {eyebrow}
            </p>
            <h2 id="market-title" className={section.title} data-optic={optic(heading)}>
              {heading}
            </h2>
          </div>
          <p className={section.lede}>{lede}</p>
        </header>

        <div className={styles.grid}>
          <Island>
            <MarketBoard copy={{ board: MARKET.board, premium: MARKET.premium }} appOrigin={appOrigin()} premiumPath={PREMIUM_PAGE_PATH} />
          </Island>
        </div>

        <div className={styles.foot}>
          <a className={styles.telegram} href={telegramUrl(channel.handle)} target="_blank" rel="noopener">
            <span className={styles.telegramIcon}>
              <TelegramIcon />
            </span>
            <span className={styles.telegramText}>
              <b>{telegram.label}</b>
              <span>
                {telegram.note} · @{channel.handle}
              </span>
            </span>
            <ArrowIcon className={styles.telegramArrow} />
          </a>
          <nav className={styles.pages} aria-label={guides}>
            <span className={styles.pagesTitle}>{guides}</span>
            {pages.map((p) => (
              <Link key={p.path} href={p.path} className={styles.page} prefetch={false}>
                {p.h1}
                <ArrowIcon />
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </section>
  );
}
