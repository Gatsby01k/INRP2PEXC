import { type ReactNode, Suspense } from 'react';
import Link from 'next/link';
import { ACTIONS, GUIDES, HERO, ONBOARDING, type SitePage, TRADER_ENTRY, pageForPath, withTerms } from '../../content/site.ts';
import { GameActions } from './_landing/cricket/GameActions.tsx';
import { GuideRobot } from './_landing/guide/GuideRobot.tsx';
import { MarketCard } from './_landing/guide/MarketCard.tsx';
import { PremiumBoard, PremiumLine } from './_landing/guide/Premium.tsx';
import { RateLine, RateTable } from './_landing/guide/RateNow.tsx';
import guide from './_landing/guide/guide.module.css';
import { appOrigin, onboardingHref } from '../../server/site.ts';
import { StructuredData } from './StructuredData.tsx';
import styles from './public.module.css';
import { optic } from '../../components/optical.ts';

/**
 * One guide. A page may bring its own first screen as `hero` — SuperCricket's do — in place of the plain heading, lede
 * and actions every guide opens with, and a `story` told between that screen and its sections. Both are passed in rather
 * than imported here so that only the page that shows them loads their code: everything this component imports is shipped
 * to every guide. The home page is not one of these: it is Bhai's window (`(home)/home/page.tsx`).
 */
export async function SitePageView({ page, hero, story }: { page: SitePage; hero?: ReactNode; story?: ReactNode }) {
  const app = appOrigin();
  const onboarding = onboardingHref();

  return (
    <>
      <StructuredData page={page} />

      {hero}
      {story}

      {/* The guide: its first screen — the sunrise, the display face, the orange action — then its sections as numbered
          sheets. A page that brings its own first screen and has no sections draws no empty column after its story. */}
      {hero && page.sections.length === 0 ? null : (
        <div className={styles.guide} lang={page.lang}>
          {hero ? null : (
            <section className={styles.hero}>
              <div className={`${styles.heroInner} ${page.led ? styles.heroGrid : ''}`}>
                <div className={styles.heroCopy}>
                <p className={styles.eyebrow}>{HERO.eyebrow}</p>
                <h1 className={styles.h1} data-optic={optic(page.h1)}>{withTerms(page.h1)}</h1>
                <p className={styles.lede}>{withTerms(page.lede)}</p>
                {/* The figure a rate search is for, in the HTML; streamed in, so the page never waits on it. */}
                {page.rate ? (
                  <Suspense fallback={null}>
                    <RateLine direction={page.rate} />
                  </Suspense>
                ) : null}
                {page.premium ? (
                  <Suspense fallback={null}>
                    <PremiumLine />
                  </Suspense>
                ) : null}
                {page.game ? (
                  <GameActions lang={page.lang} />
                ) : page.audience === 'trader' ? (
                  <>
                    <div className={styles.actions}>
                      <a className={styles.actionPrimary} href={`${app}${TRADER_ENTRY.appPath}`}>
                        {TRADER_ENTRY.label}
                      </a>
                      <Link className={styles.actionSecondary} href="/#own-desk" prefetch={false}>
                        {GUIDES.trader.earn}
                      </Link>
                    </div>
                    <p className={styles.actionNote}>{GUIDES.trader.note}</p>
                  </>
                ) : (
                  <>
                    <div className={styles.actions}>
                      {ACTIONS.map((a) => (
                        <a key={a.label} className={a.kind === 'primary' ? styles.actionPrimary : styles.actionSecondary} href={`${app}${a.appPath}`}>
                          {a.label}
                        </a>
                      ))}
                    </div>
                    <p className={styles.actionNote}>
                      {ONBOARDING.requirement}{' '}
                      <a className={styles.actionLink} href={onboarding}>
                        {ONBOARDING.label}
                      </a>
                    </p>
                  </>
                )}
                </div>
                {page.led ? (
                  <div className={guide.art}>
                    <GuideRobot say={page.led} />
                    {page.rate || page.premium ? <MarketCard /> : null}
                  </div>
                ) : null}
              </div>
            </section>
          )}

          {/* The amounts people search for, at the market's rate now: a table in the HTML, after the first screen. */}
          {!hero && page.rate ? (
            <Suspense fallback={null}>
              <RateTable direction={page.rate} />
            </Suspense>
          ) : null}
          {/* India's USDT premium, now and day by day, with the CSV to cite it from. */}
          {!hero && page.premium ? (
            <Suspense fallback={null}>
              <PremiumBoard />
            </Suspense>
          ) : null}

          <div className={styles.sections}>
            {page.sections.map((s, i) => (
              <section key={s.heading} className={styles.section}>
                <span className={styles.sectionIndex} aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h2 className={styles.h2}>{withTerms(s.heading)}</h2>
                {s.body.map((p) => (
                  <p key={p.slice(0, 40)} className={styles.body}>
                    {withTerms(p)}
                  </p>
                ))}
              </section>
            ))}
          </div>

          {/* The guide's own questions. */}
          {page.faq && page.faq.length > 0 ? (
            <section className={guide.block} aria-labelledby="guide-faq">
              <h2 id="guide-faq" className={guide.blockTitle}>
                {GUIDES.faq}
              </h2>
              <div className={guide.faq}>
                {page.faq.map((q, i) => (
                  <details key={q.question} className={guide.item} name="guide-faq" open={i === 0}>
                    <summary className={guide.question}>{q.question}</summary>
                    <p className={guide.answer}>{withTerms(q.answer)}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          {/* The guides this one leads to, chosen by hand (`SitePage.related`): the footer already links every guide. */}
          {!page.related?.length ? null : (
            <nav className={guide.block} aria-labelledby="guide-more">
              <h2 id="guide-more" className={guide.blockTitle}>
                {GUIDES.more}
              </h2>
              <div className={guide.guides}>
                {page.related.flatMap((path) => pageForPath(path) ?? []).map((p) => (
                  <Link key={p.path} href={p.path} className={guide.guideLink} prefetch={false}>
                    <b>{withTerms(p.h1)}</b>
                    <span>{withTerms(p.lede)}</span>
                  </Link>
                ))}
              </div>
            </nav>
          )}
        </div>
      )}
    </>
  );
}
