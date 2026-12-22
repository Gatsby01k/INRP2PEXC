import { type ReactNode, Suspense } from 'react';
import Link from 'next/link';
import w from '../../components/window/window.module.css';
import { ACTIONS, GUIDES, OFFER, ONBOARDING, type SitePage, TRADER_ENTRY, pageForPath, withTerms } from '../../content/site.ts';
import { appOrigin, onboardingHref } from '../../server/site.ts';
import { TRADERS_PATH } from '../../server/surface.ts';
import { GameActions } from './_landing/cricket/GameActions.tsx';
import { GuideWindow } from './_landing/guide/GuideWindow.tsx';
import { PremiumBoard, PremiumLine } from './_landing/guide/Premium.tsx';
import { RateLine, RateTable } from './_landing/guide/RateNow.tsx';
import g from './_landing/guide/guide.module.css';
import { StructuredData } from './StructuredData.tsx';

/** Which of the exchange's keys a guide leads with: its own errand. Selling, unless the page is about something else. */
const LEAD: Readonly<Record<string, number>> = { '/inr-to-usdt': 1, '/buy-usdt-in-india': 1, '/usdt-kaise-kharide': 1, '/usdt-otc-india': 2 };

/** How large the title is set, by how much of it there is: "USDT to INR" fills the wall, a question of eight words fits it. */
const titleSize = (length: number): 's' | 'm' | 'l' | 'xl' => (length <= 12 ? 's' : length <= 18 ? 'm' : length <= 27 ? 'l' : 'xl');

/**
 * One guide: what it is about on the wall, Bhai's window beside it, and two papers hung from its sill — the slip with the
 * rate and the keys, which keeps beside the reader, and the article. In the hand the two are one roll.
 *
 * A page may bring its own first screen as `hero` — SuperCricket's do — in place of the title, the window and the slip,
 * and a `story` told between that screen and its sections. Both are passed in rather than imported here so that only the
 * page that shows them loads their code: everything this component imports is shipped to every guide. The home page is not
 * one of these: it is Bhai's window (`(home)/home/page.tsx`).
 */
export async function SitePageView({ page, hero, story }: { page: SitePage; hero?: ReactNode; story?: ReactNode }) {
  const app = appOrigin();
  const title = withTerms(page.h1);
  const lead = ACTIONS[LEAD[page.path] ?? 0]!;
  return (
    <>
      <StructuredData page={page} />

      {hero}
      {story}

      {/* A page that brings its own first screen and has no sections draws no empty paper after its story. */}
      {hero && page.sections.length === 0 ? null : (
        <div className={g.guide} lang={page.lang} data-alone={hero ? '' : undefined}>
          {hero ? null : (
            <>
              <div className={g.head}>
                <h1 className={g.title} data-size={titleSize(title.length)}>
                  {title}
                </h1>
                <p className={g.lede}>{withTerms(page.lede)}</p>
              </div>
              <GuideWindow say={page.led ?? 'USDT = ₹'} direction={page.rate} inKit={page.game} />
              <div className={g.side}>
                <div className={g.slip}>
                  {/* The figure a rate search is for, in the HTML; streamed in, so the page never waits on it. */}
                  {page.rate ? (
                    <Suspense fallback={<Waiting />}>
                      <RateLine direction={page.rate} />
                    </Suspense>
                  ) : null}
                  {page.premium ? (
                    <Suspense fallback={null}>
                      <PremiumLine />
                    </Suspense>
                  ) : null}
                  {page.game ? <GameActions lang={page.lang} /> : null}
                  <p className={g.offer}>{OFFER}</p>
                  {page.game ? null : page.audience === 'trader' ? (
                    <>
                      <div className={g.keys}>
                        <a className={w.key} data-tone="black" href={`${app}${TRADER_ENTRY.appPath}`}>
                          {TRADER_ENTRY.label}
                        </a>
                        <Link className={w.key} data-tone="paper" data-size="md" href={`${TRADERS_PATH}#money`} prefetch={false}>
                          {GUIDES.trader.earn}
                        </Link>
                      </div>
                      <p className={g.fine}>{GUIDES.trader.note}</p>
                    </>
                  ) : (
                    <>
                      <div className={g.keys}>
                        {[lead, ...ACTIONS.filter((a) => a !== lead)].map((a) => (
                          <a key={a.label} className={w.key} {...(a === lead ? {} : { 'data-tone': 'paper', 'data-size': 'md' })} href={`${app}${a.appPath}`}>
                            {a.label}
                          </a>
                        ))}
                      </div>
                      <p className={g.fine}>
                        {ONBOARDING.requirement} <a href={onboardingHref()}>{ONBOARDING.label}</a>
                      </p>
                    </>
                  )}
                  <span className={`${w.zig} ${g.torn}`} aria-hidden="true" />
                </div>
              </div>
            </>
          )}

          <div className={g.paper}>
            {/* The amounts people search for, at the market's rate now: a table in the HTML, first on the paper. */}
            {!hero && page.rate ? (
              <Suspense fallback={null}>
                <RateTable direction={page.rate} />
              </Suspense>
            ) : null}
            {/* India's USDT premium, now and day by day, with the CSV to cite it from. */}
            {!hero && page.premium ? (
              <Suspense fallback={null}>
                <PremiumBoard sellHref={`${app}${ACTIONS[0]!.appPath}`} />
              </Suspense>
            ) : null}

            <div className={`${g.part} ${g.article}`}>
              {page.sections.map((s) => (
                <section key={s.heading} className={g.section}>
                  <h2>{withTerms(s.heading)}</h2>
                  {s.body.map((p) => (
                    <p key={p.slice(0, 40)}>{withTerms(p)}</p>
                  ))}
                </section>
              ))}
            </div>

            {/* The guide's own questions. */}
            {page.faq && page.faq.length > 0 ? (
              <section className={g.part} aria-labelledby="guide-faq">
                <h2 id="guide-faq">{GUIDES.faq}</h2>
                <div className={g.faq}>
                  {page.faq.map((q, i) => (
                    <details key={q.question} name="guide-faq" open={i === 0}>
                      <summary>{q.question}</summary>
                      <p>{withTerms(q.answer)}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
            <span className={w.zig} aria-hidden="true" />
          </div>

          {/* The guides this one leads to, chosen by hand (`SitePage.related`): the foot already links every guide. */}
          {!page.related?.length ? null : (
            <nav className={g.more} aria-labelledby="guide-more">
              <h2 id="guide-more">{GUIDES.more}</h2>
              <ul className={g.slips}>
                {page.related.flatMap((path) => pageForPath(path) ?? []).map((p) => (
                  <li key={p.path}>
                    <Link href={p.path} prefetch={false}>
                      <b>{withTerms(p.h1)}</b>
                      <svg className={g.go} viewBox="0 0 22 22" aria-hidden="true" focusable="false">
                        <path d="M3 11h15M12 5l6 6-6 6" />
                      </svg>
                      <span>{withTerms(p.lede)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      )}
    </>
  );
}

/** The rate's place while it is read: the same lines, unprinted, so what follows does not move when it comes. */
const Waiting = () => (
  <p className={`${g.now} ${g.waiting}`} aria-hidden="true">
    <span>{GUIDES.rate.title}</span>
    <b className={`${w.wide} ${g.figure}`}>₹</b>
    <span className={g.unit}>…</span>
  </p>
);
