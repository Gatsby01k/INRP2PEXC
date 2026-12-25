import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { dayOf } from '@inrp2p/robot/super-over';
import { Island } from '../../../components/Island.tsx';
import { MarkSign } from '../../../components/window/Logo.tsx';
import w from '../../../components/window/window.module.css';
import { ABOUT_PATH, WORKSPACE_ENTRY, marginText, pageForPath } from '../../../content/site.ts';
import { ALERT_WORDS } from '../../../content/window/alert.ts';
import { ASKED_WORDS } from '../../../content/window/asked.ts';
import { HOME_WORDS } from '../../../content/window/home.ts';
import { clock } from '../../../i18n/clock.ts';
import { HTML_LANG } from '../../../i18n/lang.ts';
import { currentLang } from '../../../i18n/server.ts';
import { KITS } from '../../(client)/_play/kits.ts';
import { matchOn } from '../../(client)/_play/match.ts';
import { botName } from '../../../server/bot-name.ts';
import { marketReading } from '../../../server/market.ts';
import { pageNow } from '../../../server/page-now.ts';
import { appOrigin, mailto, onboardingHref, siteContacts } from '../../../server/site.ts';
import { GAME_PATH, PARTNERS_PATH, TRADERS_PATH } from '../../../server/surface.ts';
import { pageMetadata } from '../../(public)/metadata.ts';
import { StructuredData } from '../../(public)/StructuredData.tsx';
import { HomeAppOffer } from '../_home/HomeApp.tsx';
import { HomeDealProvider, Last } from '../_home/HomeDeal.tsx';
import { HomeHero } from '../_home/HomeHero.tsx';
import { HomeFoot, HomeTop, IphoneSteps, Large, OwnWindow, People, PhoneApp, Prices, Questions } from '../_home/HomeParts.tsx';
import { How } from '../_home/How.tsx';
import h from '../_home/home.module.css';

export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#f04e23' };

/**
 * The public home page: Bhai's cash window (DECISIONS D-47).
 *
 * It lives at `/home` in the route tree and is served at `/` by a rewrite in the proxy, because `/` in this
 * build is already the operator desk and two route groups cannot both own one path. The rewrite is one-way: a
 * request for `/home` is refused by the public host's gate, so the page has exactly one URL and the canonical
 * link, the sitemap and the structured data all agree on which.
 *
 * It says one thing — sell USDT, get rupees, and Bhai holds the USDT until you have seen them — and leaves the long
 * answers to the guides. The addresses other pages link to (`/#rate`, `/#how-it-works`, `/#why`, `/#otc`, `/#app`,
 * `/#own-desk`, `/#faq`) each still land on their part.
 */
const PATH: string = '/';

export async function generateMetadata(): Promise<Metadata> {
  const page = pageForPath(PATH);
  return page ? pageMetadata(page) : {};
}

/** The rate is worth a moment of the page's time and no more: past it, the page goes out and the browser reads it. */
const RATE_WAIT_MS = 250;
/** The minutes after the first line at which the example's next lines are printed. */
const EXAMPLE_MINUTES = [0, 1, 6, 11];

export default async function Page() {
  const page = pageForPath(PATH);
  if (!page) notFound();
  const lang = await currentLang();
  const words = HOME_WORDS[lang];
  const now = pageNow();
  // India's match today, on India's calendar: Bhai is dressed for it (ADR 0050).
  const match = matchOn(dayOf(now));
  const reading = await Promise.race([marketReading(), new Promise<null>((r) => setTimeout(r, RATE_WAIT_MS, null))]);
  const paise = (v: string | null | undefined) => (v ? `${v.split('.')[0]}.${`${v.split('.')[1] ?? ''}00`.slice(0, 2)}` : null);
  const rates = reading ? { SELL_USDT: paise(reading.SELL_USDT), BUY_USDT: paise(reading.BUY_USDT), at: reading.at.toISOString() } : null;
  const app = appOrigin();
  const tail = lang === 'en' ? '' : `lang=${lang}`;
  const workspace = `${app}/${tail && `?${tail}`}`;
  const times = EXAMPLE_MINUTES.map((m) => {
    const at = new Date(now + m * 60_000);
    return { iso: at.toISOString(), text: clock(at, lang) };
  });
  const contacts = siteContacts();
  const bot = botName();
  return (
    <div className={`${w.wall} ${h.home}`} lang={HTML_LANG[lang]}>
      <StructuredData
        page={page}
        questions={words.faq.items.map(([question, answer]) => ({ question, answer }))}
        lang={lang === 'en' ? 'en-IN' : HTML_LANG[lang]}
      />
      <a className={h.skip} href="#content">
        {words.skip}
      </a>
      <HomeTop words={words.nav} lang={lang} signIn={`${app}${WORKSPACE_ENTRY.appPath}${tail && `?${tail}`}`} />
      <main id="content" tabIndex={-1}>
        {/* One deal, written on the slip and asked for by every key of the page (D-52). */}
        <HomeDealProvider words={words.hero} about={ASKED_WORDS[lang]} lang={lang} rates={rates} appOrigin={app}>
          {/* The slip's serial is the day it is written. */}
          <HomeHero
            words={words.hero}
            lang={lang}
            serial={dayOf(now).replaceAll('-', '').slice(2)}
            match={match ? `IND V ${KITS[match.rival].short.toUpperCase()} TODAY` : null}
            gameHref={GAME_PATH}
            alert={bot ? { bot, words: ALERT_WORDS[lang], lang } : null}
          />
          <div className={h.roll}>
            <How words={words.how} times={times} />
            <People words={words.people} more={words.footer.about} />
            <OwnWindow words={words.own} href={TRADERS_PATH} margin={marginText()} rate={rates?.SELL_USDT ?? null} />
            <div className={h.board}>
              <Questions words={words.faq} />
              <Prices words={words.prices} rates={rates} />
              <Large words={words.large} />
              <PhoneApp words={words.app} />
            </div>
            <Last words={words.last} />
          </div>
          <div className={h.end} aria-hidden="true" data-deal-end="">
            <span className={w.zig} />
          </div>
        </HomeDealProvider>
      </main>
      <Island>
        <IphoneSteps words={words.app.steps} workspace={workspace} />
        <HomeAppOffer words={words.app} workspace={workspace}>
          <MarkSign />
        </HomeAppOffer>
      </Island>
      <HomeFoot
        words={words.footer}
        app={app}
        contacts={[
          { label: words.footer.about, href: ABOUT_PATH },
          { label: words.footer.traders, href: TRADERS_PATH },
          { label: words.footer.partners, href: PARTNERS_PATH },
          { label: 'SuperCricket', href: GAME_PATH },
          { label: words.footer.open, href: onboardingHref() },
          ...(contacts.desk ? [{ label: contacts.desk, href: mailto(contacts.desk) }] : []),
          ...(contacts.security ? [{ label: contacts.security, href: mailto(contacts.security) }] : []),
        ]}
      />
    </div>
  );
}
