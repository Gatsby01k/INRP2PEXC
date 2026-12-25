import { type ReactNode, Suspense } from 'react';
import Link from 'next/link';
import w from '../../components/window/window.module.css';
import { ABOUT_PATH, ACTIONS, GUIDES, GUIDE_FRAME, RATE_LABELS, type SitePage, TRADER_ENTRY, pageForPath, withTerms } from '../../content/site.ts';
import { ALERT_WORDS } from '../../content/window/alert.ts';
import { HOME_WORDS } from '../../content/window/home.ts';
import { LANG_PARAM } from '../../i18n/lang.ts';
import { botName } from '../../server/bot-name.ts';
import { livePage, premiumNow, rateNow, recentDays } from '../../server/live-page.ts';
import { SAMPLE } from '../../server/rate-figures.ts';
import { appOrigin, onboardingHref } from '../../server/site.ts';
import { TRADERS_PATH } from '../../server/surface.ts';
import { DealBar } from './_landing/bar/DealBar.tsx';
import { GameActions } from './_landing/cricket/GameActions.tsx';
import { GuideWindow } from './_landing/guide/GuideWindow.tsx';
import { PremiumBoard, PremiumLine } from './_landing/guide/Premium.tsx';
import { RateDays, RateGap, RateLine, RateTable } from './_landing/guide/RateNow.tsx';
import { RateSum } from './_landing/guide/RateSum.tsx';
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
 * A rate page is drawn with the market's figures already in it (`server/live-page.ts`): in its first line, on the sign,
 * on the slip, in its tables and its answers. They are the page, so it waits for them, for a moment and no longer.
 *
 * A page may bring its own first screen as `hero` — SuperCricket's do — in place of the title, the window and the slip,
 * and a `story` told between that screen and its sections. Or it keeps the guide's own screen and brings what hangs from
 * the window as `slip`, in place of the exchange's keys, and what its paper says `first`, before the article: the page
 * about INRP2P does. All are passed in rather than imported here so that only the page that shows them loads their code:
 * everything this component imports is shipped to every guide. The home page is not one of these: it is Bhai's window
 * (`(home)/home/page.tsx`).
 */
export async function SitePageView({ page: written, hero, story, slip, first }: { page: SitePage; hero?: ReactNode; story?: ReactNode; slip?: ReactNode; first?: ReactNode }) {
  const [page, now, days, premium] = await Promise.all([
    livePage(written),
    written.rate ? rateNow(written.rate) : null,
    written.today ? recentDays() : null,
    written.premium ? premiumNow() : null,
  ]);
  const app = appOrigin();
  const title = withTerms(page.h1);
  const lang = page.lang ?? 'en';
  const frame = GUIDE_FRAME[lang];
  const labels = RATE_LABELS[lang];
  // A guide in Hinglish leads to the app in Hinglish.
  const tongue = lang === 'en' ? '' : `${LANG_PARAM}=hg`;
  const into = (path: string): string => `${app}${path}${tongue && `${path.includes('?') ? '&' : '?'}${tongue}`}`;
  const lead = LEAD[page.path] ?? 0;
  const spoken = lang === 'en' ? 'en' : 'hg';
  const bot = now ? botName() : null;
  const keys = [lead, ...ACTIONS.map((_, i) => i).filter((i) => i !== lead)].map((i) => ({ label: frame.keys[i]!, href: into(ACTIONS[i]!.appPath), lead: i === lead }));

  // A guide keeps its deal at the foot of a phone's screen (`DealBar`); a page with a slip or a first screen of its own does not.
  const kept = !hero && !slip && !page.game;

  /** What the visitor does here: the exchange's keys, and what a deal needs first. */
  const actions = (
    <>
      <p className={g.offer}>{frame.offer}</p>
      {/* On a rate page the first key is the sum's own: it asks for the amount typed. */}
      <div className={now ? g.rest : g.keys}>
        {keys
          .filter((k) => !now || !k.lead)
          .map((k) => (
            <a key={k.href} className={w.key} {...(k.lead ? { 'data-deal-key': '' } : { 'data-tone': 'paper', 'data-size': 'md' })} href={k.href}>
              {k.label}
            </a>
          ))}
      </div>
      {now ? null : <DealBar name={frame.bar} line={frame.offer} label={keys[0]!.label} href={keys[0]!.href} lang={lang} />}
      <p className={g.fine}>
        {frame.requirement} <a href={`${onboardingHref()}${tongue && `?${tongue}`}`}>{frame.open}</a>
      </p>
    </>
  );

  return (
    <>
      <StructuredData page={page} read={now?.reading.at ?? premium?.now?.at} since={premium?.whole ? premium.days[0]?.day : undefined} />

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
              <GuideWindow say={page.led ?? 'USDT = ₹'} direction={page.rate} opened={now?.opened} inKit={page.game} />
              <div className={g.side}>
                <div className={g.slip}>
                  {page.rate ? (
                    <RateLine now={now} direction={page.rate} labels={labels} none={HOME_WORDS[spoken].hero}>
                      {now ? (
                        <RateSum
                          direction={page.rate}
                          opened={now.opened}
                          amount={String(SAMPLE[page.rate])}
                          words={labels.sum[page.rate]}
                          plain={frame.keys[lead]!}
                          bar={{ name: frame.bar, line: frame.offer, lang }}
                          app={app}
                          tail={tongue && `&${tongue}`}
                          alert={bot ? { bot, words: ALERT_WORDS[spoken], lang: spoken } : null}
                        />
                      ) : null}
                      {actions}
                    </RateLine>
                  ) : (
                    <>
                      {/* The premium is the page's figure when it is to hand; read a little longer, it comes after the page. */}
                      {page.premium ? (
                        premium === undefined ? (
                          <Suspense fallback={null}>
                            <PremiumLine />
                          </Suspense>
                        ) : (
                          <PremiumLine reading={premium} />
                        )
                      ) : null}
                      {page.game ? <GameActions lang={page.lang} /> : null}
                      {slip ? (
                        slip
                      ) : page.game ? (
                        <p className={g.offer}>{frame.offer}</p>
                      ) : page.audience === 'trader' ? (
                        <>
                          <p className={g.offer}>{frame.offer}</p>
                          <div className={g.keys}>
                            <a className={w.key} data-tone="black" href={into(TRADER_ENTRY.appPath)} data-deal-key="">
                              {TRADER_ENTRY.label}
                            </a>
                            <Link className={w.key} data-tone="paper" data-size="md" href={`${TRADERS_PATH}#money`} prefetch={false}>
                              {GUIDES.trader.earn}
                            </Link>
                          </div>
                          <p className={g.fine}>{GUIDES.trader.note}</p>
                          <DealBar name={TRADER_ENTRY.label} line={withTerms(GUIDES.trader.bar)} label={TRADER_ENTRY.label} href={into(TRADER_ENTRY.appPath)} tone="black" lang={lang} />
                        </>
                      ) : (
                        actions
                      )}
                    </>
                  )}
                  <span className={`${w.zig} ${g.torn}`} aria-hidden="true" />
                </div>
              </div>
            </>
          )}

          <div className={g.paper}>
            {/* First on the paper of a rate page: what the dollar's rate leaves out, the amounts people search for, the last days. */}
            {now && page.rate ? (
              <>
                {page.today ? <RateGap now={now} labels={labels.gap} /> : null}
                <RateTable now={now} direction={page.rate} labels={labels.table} />
                {days && days.length > 1 ? <RateDays days={days} at={now.reading.at} labels={labels.days} /> : null}
              </>
            ) : null}
            {/* India's USDT premium, now and day by day, with the CSV to cite it from. */}
            {!hero && page.premium ? (
              premium === undefined ? (
                <Suspense fallback={null}>
                  <PremiumBoard sellHref={into(ACTIONS[0]!.appPath)} />
                </Suspense>
              ) : (
                <PremiumBoard reading={premium} sellHref={into(ACTIONS[0]!.appPath)} />
              )
            ) : null}

            {first}

            <div className={`${g.part} ${g.article}`}>
              {page.sections.map((s) => (
                <section key={s.heading} className={g.section}>
                  <h2>{withTerms(s.heading)}</h2>
                  {s.body.map((p) => (
                    <p key={p.slice(0, 40)}>{withTerms(p)}</p>
                  ))}
                </section>
              ))}
              {/* Whose words these are, and who that is. The page about INRP2P says it at length, and a game needs no author. */}
              {page.about || page.game ? null : (
                <p className={g.by}>
                  {frame.by.line}{' '}
                  <Link href={ABOUT_PATH} prefetch={false}>
                    {frame.by.who}
                  </Link>
                </p>
              )}
            </div>

            {/* The guide's own questions. */}
            {page.faq && page.faq.length > 0 ? (
              <section className={g.part} aria-labelledby="guide-faq">
                <h2 id="guide-faq">{frame.faq}</h2>
                <div className={g.faq}>
                  {page.faq.map((q, i) => (
                    <details key={q.question} name="guide-faq" open={i === 0}>
                      <summary>{withTerms(q.question)}</summary>
                      <p>{withTerms(q.answer)}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
            <span className={w.zig} aria-hidden="true" {...(kept ? { 'data-deal-end': '' } : {})} />
          </div>

          {/* The guides this one leads to, chosen by hand (`SitePage.related`): the foot already links every guide. */}
          {!page.related?.length ? null : (
            <nav className={g.more} aria-labelledby="guide-more">
              <h2 id="guide-more">{frame.more}</h2>
              <ul className={g.slips}>
                {page.related.flatMap((path) => pageForPath(path) ?? []).map((p) => (
                  <li key={p.path} lang={p.lang ?? 'en'}>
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
