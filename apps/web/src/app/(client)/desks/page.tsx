import Link from 'next/link';
import { type ClientDeskRow, clientDesks } from '@inrp2p/quotes';
import { OwnWindow, frameOf } from '../../../components/window/OwnWindow.tsx';
import { SignLights } from '../../../components/window/Sign.tsx';
import w from '../../../components/window/window.module.css';
import { DESK_WORDS, type DeskWords } from '../../../content/window/desks.ts';
import { dayMonth } from '../../../i18n/clock.ts';
import { HTML_LANG, type Lang, say } from '../../../i18n/lang.ts';
import { currentLang } from '../../../i18n/server.ts';
import { memberPage } from '../../../server/client.ts';
import { PageHead } from '../_workspace/PageHead.tsx';
import { rate, usdt } from '../desk/_ui/format.ts';
import styles from './desks.module.css';

export const dynamic = 'force-dynamic';

/**
 * The traders this client has asked for a price or taken a link from (ADR 0020), as a row of their windows: each in its
 * own colour with its name in lights, its two prices on the paper under it and what the two have done together. The most
 * recently used first; a window whose shutter is down takes no deals now.
 */
export default async function MyDesksPage() {
  const ctx = await memberPage();
  const [desks, lang] = await Promise.all([clientDesks(ctx.db, ctx.member.clientId), currentLang()]);
  const x = DESK_WORDS[lang];
  return (
    <>
      <PageHead title={x.page} />
      <main className={styles.street} lang={HTML_LANG[lang]}>
        {desks.length === 0 ? (
          <section className={styles.front} aria-labelledby="none">
            <OwnWindow frame="orange" shut className={styles.window} />
            <div className={styles.ledge} aria-hidden="true" />
            <div className={styles.paper}>
              <h2 id="none" className={styles.shut}>
                {x.none[0]}
              </h2>
              <p className={styles.none}>{x.none[1]}</p>
              <Link className={w.key} data-size="md" href="/exchange">
                {x.bhai}
              </Link>
            </div>
          </section>
        ) : (
          desks.map((d) => <Front key={d.handle} desk={d} words={x} lang={lang} />)
        )}
      </main>
    </>
  );
}

function Front({ desk: d, words: x, lang }: { desk: ClientDeskRow; words: DeskWords; lang: Lang }) {
  const refuses = d.relation === 'BLOCKED';
  const shut = refuses || d.deskStatus !== 'LIVE';
  const priced = d.prices.SELL_USDT !== null || d.prices.BUY_USDT !== null;
  const still = refuses ? x.refuses : shut ? x.closed : priced ? null : x.noPrices[0];
  const together = [
    d.completedDeals > 0 ? say(d.completedDeals === 1 ? x.deal : x.deals, { n: d.completedDeals, usdt: usdt(d.completedUsdt, false) }) : say(x.since, { date: dayMonth(d.since, lang) }),
    ...(d.openDeals > 0 ? [say(x.running, { n: d.openDeals })] : []),
  ];
  return (
    <article className={styles.front} aria-labelledby={`desk-${d.handle}`}>
      <h2 id={`desk-${d.handle}`} className={styles.name}>
        <SignLights text={d.displayName} />
      </h2>
      <OwnWindow frame={frameOf(d.no)} shut={shut} className={styles.window} />
      <div className={styles.ledge} aria-hidden="true" />
      <div className={styles.paper}>
        {still ? (
          <p className={styles.shut}>{still}</p>
        ) : (
          <dl className={w.fields}>
            {([[x.sellAt, d.prices.SELL_USDT], [x.buyAt, d.prices.BUY_USDT]] as const).map(([label, price]) => (
              <div key={label} className={w.field}>
                <dt>{label}</dt>
                <dd className={w.num} data-off={price === null || undefined}>
                  {price === null ? x.off : rate(price)}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className={styles.together}>
          {together.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
        <Link className={w.key} data-size="md" data-tone={still ? 'paper' : undefined} href={`/desks/${d.handle}`} aria-label={`${still ? x.look : x.open}, ${d.displayName}`}>
          {still ? x.look : x.open}
        </Link>
      </div>
    </article>
  );
}
