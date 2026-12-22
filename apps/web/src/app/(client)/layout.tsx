import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { APP_METADATA, APP_VIEWPORT } from '../../server/app-frame.ts';
import { workspacePage } from '../../server/client.ts';
import { mailto, publicOrigin, siteContacts } from '../../server/site.ts';
import { workspaceFrame } from '../../server/workspace-frame.ts';
import { APK_PATH, BHAI_COOKIE } from '../../server/surface.ts';
import { AppRuntime } from '../../components/AppRuntime.tsx';
import { Face } from '../../components/window/Face.tsx';
import { LangKey } from '../../components/window/LangSwitch.tsx';
import { MarkSign } from '../../components/window/Stamp.tsx';
import { ROOM } from '../../components/window/over.ts';
import { FRAME_WORDS } from '../../content/window/frame.ts';
import { MENU_WORDS } from '../../content/window/menu.ts';
import { HTML_LANG, say } from '../../i18n/lang.ts';
import { currentLang } from '../../i18n/server.ts';
import { AppUpdate } from './_workspace/AppUpdate.tsx';
import { ClaimBhai } from './_workspace/ClaimBhai.tsx';
import { AccountMenu } from './_workspace/AccountMenu.tsx';
import { Ticker } from './_workspace/Ticker.tsx';
import { CommandMenu, type CommandEntry } from './_workspace/CommandMenu.tsx';
import { LiveDeal } from './_workspace/LiveDeal.tsx';
import { Odometer } from './_workspace/Odometer.tsx';
import { PageTransition } from './_workspace/PageTransition.tsx';
import { RobotPresence } from './_robot/RobotPresence.tsx';
import { NotificationsLink } from './_workspace/NotificationsLink.tsx';
import { PAGE_HEAD_ID } from './_workspace/PageHead.tsx';
import { ClientNav, type ClientNavEntry } from './Nav.tsx';
import styles from './shell.module.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = APP_METADATA;
export const viewport: Viewport = APP_VIEWPORT;

const ENTRIES: ClientNavEntry[] = [
  { href: '/exchange', label: 'Sell and buy' },
  { href: '/history', label: 'Passbook' },
  { href: '/destinations', label: 'Bank and wallet' },
  { href: '/traders', label: 'Traders' },
];

/** A client that provides capacity only, or a trader applicant: Traders is the whole of their workspace. */
const TRADER_ENTRIES: ClientNavEntry[] = [
  { href: '/traders', label: 'Traders' },
  // A trader's phone bar carries its orders and its reserve too (mock-up v3); on a desk they are on the Traders page.
  { href: '/traders/orders', label: 'Orders', phone: true },
  { href: '/traders/reserve', label: 'Reserve', phone: true },
];

/** A trader's own exchange (ADR 0020): its desk comes first, before the programme it trades through. */
const DESK: ClientNavEntry = { href: '/desk', label: 'My desk' };
const DESKS: ClientNavEntry = { href: '/desks', label: 'Desks' };
const withDesk = (entries: ClientNavEntry[]): ClientNavEntry[] => {
  const at = entries.findIndex((e) => e.href === '/traders');
  return [...entries.slice(0, at), DESK, ...entries.slice(at)];
};

/** Signed in with no account yet (D-17): open one for the Exchange, or apply to provide capacity. */
const NEW_ENTRIES: ClientNavEntry[] = [
  { href: '/open-account', label: 'Open account' },
  { href: '/traders', label: 'Traders' },
];

/** The desk's own sections, beside the workspace's in the sidebar and in the command menu. */
const DESK_SECTIONS: ClientNavEntry[] = [
  { href: '/desk', label: 'Today' },
  { href: '/desk/deals', label: 'Deals' },
  { href: '/desk/prices', label: 'Prices' },
  { href: '/desk/clients', label: 'Clients' },
  { href: '/desk/team', label: 'Team' },
  { href: '/desk/settings', label: 'Page' },
];

/**
 * The client workspace. Everything inside it has already been through `workspacePage()`, so a page never asks whether
 * someone is signed in — only what their client has. One sign-in reaches it, and what it offers follows from the
 * account: a client with the Exchange sees all four sections; a trader applicant, or a client that provides capacity
 * only, sees Traders.
 *
 * It is one wall on every page (DECISIONS D-47): the mark and the name, the sections down the wall's left on a computer
 * and under the thumb on a phone, and this person's own things over its right — the language, search, notifications,
 * the account and, when a deal waits on them, that deal in lights (`LiveDeal`). Under it each page lays out its own
 * work: a sign with its name and the papers under it, or Bhai's window (`shell.module.css`).
 */
export default async function ClientLayout({ children }: { children: ReactNode }) {
  const ctx = await workspacePage();
  const member = ctx.access.kind === 'MEMBER' ? ctx.access.member : null;
  // What the frame shows besides the person, read together (one round trip, not five).
  const [{ unread, held, trader, dealsWithDesks, bhai }, jar, lang] = await Promise.all([workspaceFrame(ctx.db, member), cookies(), currentLang()]);
  const words = FRAME_WORDS[lang];
  const mine = MENU_WORDS[lang];
  // Bring a bhai (ADR 0039): an account opened after arriving through someone's invite link claims it.
  const inviteToClaim = member !== null && jar.has(BHAI_COOKIE);
  const { desk } = siteContacts();
  const site = await publicOrigin();
  // A trader runs a desk: approved or paused, or already with one open.
  const desks = trader !== null && (trader.status === 'APPROVED' || trader.status === 'PAUSED');
  const ownDesk = desks ? (trader.desk ?? undefined) : undefined;
  const home = member?.exchangeAccess ? '/exchange' : desks ? '/desk' : member ? '/traders' : '/open-account';
  const base = member?.exchangeAccess ? ENTRIES : member ? TRADER_ENTRIES : NEW_ENTRIES;
  const withDesks = dealsWithDesks && member?.exchangeAccess ? [base[0]!, DESKS, ...base.slice(1)] : base;
  const entries = desks ? withDesk(withDesks) : withDesks;
  // The sections in the person's language (D-47); a page that is still only in English keeps its own words inside.
  const sections = entries.map((e) => ({ ...e, label: words.nav[e.href]?.[0] ?? e.label, short: words.nav[e.href]?.[1] ?? e.label }));
  const name = member?.clientName ?? ctx.access.name;

  const { groups } = mine.search;
  const commands: CommandEntry[] = [
    ...sections.filter((e) => !e.phone).map((e) => ({ href: e.href, label: e.label, group: groups.pages, also: FRAME_WORDS.en.nav[e.href]?.[0] ?? '' })),
    ...(ownDesk ? DESK_SECTIONS.map((e) => ({ href: e.href, label: e.label, group: groups.desk, hint: ownDesk.displayName })) : []),
    ...(member ? [{ href: '/notifications', label: mine.bell, group: groups.account, also: MENU_WORDS.en.bell, ...(unread > 0 ? { hint: say(mine.unread, { count: unread }) } : {}) }] : []),
    { href: '/robot', label: words.askBhai, group: groups.account, also: FRAME_WORDS.en.askBhai },
    ...(member && bhai ? [{ href: '/invite', label: mine.invite, group: groups.account, also: MENU_WORDS.en.invite }] : []),
    // ADR 0026: everyone who can sign in has Account & security — how they sign in and confirm is theirs, client or not.
    { href: '/account', label: mine.account, group: groups.account, also: MENU_WORDS.en.account },
    ...(member && desks ? [{ href: '/account/team', label: mine.team, group: groups.account, also: MENU_WORDS.en.team }] : []),
  ];

  return (
    // ADR 0036: where an Android phone without the app gets it, for the deal pages' "Watch for the SMS".
    <div className={`${ROOM} ${styles.shell}`} data-app-get={`${site}/app`}>
      <Face />
      {/* A full load draws the page itself, never its loading shape first (ADR 0021 §4.5). On a phone the stylesheets
          land after the page's HTML; at that moment the browser would draw the frame and the loading shape, and React
          then holds the page, already read, 300 ms behind that first frame. This asks the browser to draw nothing until
          the page's heading has been read, so its first frame is the page. React lifts it into the document's head, the
          only place that can hold a first paint: on a click it lands in a page already drawn and does nothing, and the
          shape opens the section at once (§2.3). A browser that does not know `expect` draws as before. */}
      <link rel="expect" href={`#${PAGE_HEAD_ID}`} blocking="render" />
      {/* What this frame says is in the chosen language; the page inside it names its own, a trader's being English. */}
      <header className={styles.header} lang={HTML_LANG[lang]}>
        <div className={styles.mastheadInner}>
          <Link href={home} className={styles.brand} aria-label="INRP2P workspace">
            <MarkSign className={styles.brandSign} />
            <span className={styles.brandName}>
              INRP2P <span className={styles.brandSub}>Exchange</span>
            </span>
          </Link>
          <ClientNav entries={sections} label={words.sections} />
          <div className={styles.headerActions}>
            {member ? <Ticker label={words.rateBoard} className={styles.barRate} middle={desks} /> : null}
            {/* One island in the bar: the robot (ADR 0034) — what matters now, a question to ask it — and, when a deal
                waits on this person, that deal growing out of it with its time lit, on every page. */}
            <div className={styles.island}>
              <RobotPresence lang={lang} />
              {member ? <LiveDeal words={words.live} /> : null}
            </div>
            <LangKey lang={lang} label={words.language} className={styles.langKey} />
            <span className={styles.barSearch}>
              <CommandMenu entries={commands} words={mine.search} lang={lang} />
            </span>
            {member ? (
              <NotificationsLink words={mine} unread={unread} className={styles.iconButton} iconClassName={styles.toolIcon} badgeClassName={styles.unread} />
            ) : null}
            <AccountMenu words={mine} lang={lang} name={name} email={ctx.access.label} role={member ? (mine.roles[member.role as keyof typeof mine.roles] ?? mine.roles.CLIENT_VIEWER) : null} hasAccount bhai={member !== null && bhai} />
          </div>
        </div>
      </header>

      {/* The page as an app (ADR 0035): the offline worker, the unread count on the icon, the Android app's version —
          and, in an Android app older than the site's, the update one tap away. */}
      <AppRuntime unread={unread} />
      <AppUpdate apk={`${site}${APK_PATH}`} lang={lang} />
      {inviteToClaim ? <ClaimBhai /> : null}
      {held ? (
        <p className={styles.holdNotice} role="status" lang={HTML_LANG[lang]} data-testid="payments-reconciling">
          {mine.held}
        </p>
      ) : null}

      {/* Moving between pages, the work settles out and the next page rises in; the bar stays (app.css `.ix-page`). */}
      <PageTransition>
        <div className={styles.workspace}>
          {children}
        </div>
      </PageTransition>
      <Odometer />

      {desk ? (
        <footer className={styles.footer} lang={HTML_LANG[lang]}>
          <a className={styles.footerLink} href={mailto(desk, 'Question from the workspace')}>
            {mine.contact}
          </a>
        </footer>
      ) : null}
    </div>
  );
}
