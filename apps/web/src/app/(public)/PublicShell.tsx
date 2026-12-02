import type { ReactNode } from 'react';
import Link from 'next/link';
import { getImageProps } from 'next/image';
import mark from '../../../../../brand/inrp2p-mark.png';
import { APP_PATHS, type AccountNetwork, CLOSING, FOOTER, FOOTER_NOTE, NAV, OWN_ACCOUNTS, OWN_DESK, SITE_NAME, SITE_PAGES, TAGLINE, TRADER_ENTRY, WORKSPACE_ENTRY, withTerms } from '../../content/site.ts';
import { NetworkIcon } from './_landing/icons.tsx';
import { NavSpy } from './_landing/NavSpy.tsx';
import { Ticker } from './_landing/Ticker.tsx';
import { AppReach } from './_landing/app/AppReach.tsx';
import { IosSheet } from './_landing/app/IosSheet.tsx';
import { appOrigin, mailto, onboardingHref, siteContacts } from '../../server/site.ts';
import { TRADERS_PATH } from '../../server/surface.ts';
import { LedSign } from './_landing/led/LedSign.tsx';
import { Island } from '../../components/Island.tsx';
import styles from './public.module.css';

/** The sign the footer ends on, in the robot's LEDs: the mark's name. */
const SIGN = 'INRP2P';

/**
 * One footer link. A path on this site goes through `Link` (not prefetched: the masthead already prefetches the
 * pages people go to next, and the footer would only repeat those requests); the client app and a mail address
 * are plain links, because they are somewhere else.
 */
interface FooterLink {
  readonly label: string;
  readonly href: string;
  /** Shown under the label: an address is worth reading before it is clicked. */
  readonly detail?: string;
  /** One of INRP2P's own accounts: drawn with its network's mark, and opened in a tab of its own. */
  readonly network?: AccountNetwork;
}

function FooterGroup({ title, links, wide }: { title: string; links: readonly FooterLink[]; wide?: boolean }) {
  if (links.length === 0) return null;
  return (
    // A long group (the guides) is set in two columns of its own, so the footer's columns end at about one height.
    <div className={styles.footerGroup} data-wide={wide ? '' : undefined}>
      <h2 className={styles.footerHeading}>{title}</h2>
      <ul className={styles.footerList}>
        {links.map((l) => (
          <li key={l.href}>
            {l.href.startsWith('/') ? (
              <Link href={l.href} className={styles.footerLink} prefetch={false}>
                {l.label}
              </Link>
            ) : l.network ? (
              // The label keeps the column's whole measure; the network's mark goes on the line of the name it marks.
              <a href={l.href} className={styles.footerLink} data-account="" target="_blank" rel="noopener noreferrer">
                {l.label}
                <span className={styles.footerDetail}>
                  <NetworkIcon network={l.network} label={l.label} className={styles.footerMark} />
                  {l.detail}
                </span>
              </a>
            ) : (
              <a href={l.href} className={styles.footerLink}>
                {l.label}
                {l.detail ? <span className={styles.footerDetail}>{l.detail}</span> : null}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The masthead entry's glyph, in the execution flow's own drawing: a station on the rail and the line leaving it.
 * The head carries a stub of the line with it, so when it moves along the line reads as running further rather
 * than coming apart. Drawn on a 1:1 grid, with room left at the tip for that move.
 */
function EntryGlyph({ className, headClassName }: { className?: string | undefined; headClassName?: string | undefined }) {
  return (
    <svg className={className} width="22" height="12" viewBox="0 0 22 12" fill="none" aria-hidden="true" focusable="false">
      <circle cx="2" cy="6" r="1.6" fill="currentColor" />
      <path d="M6 6h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path className={headClassName} d="M11 6h6.5 M14 2.5 17.5 6 14 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The masthead's mark for the app (ADR 0035): a phone, drawn at the size of the link's text. */
function PhoneGlyph({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="2.75" width="10" height="18.5" rx="2.6" />
      <path d="M10.6 18.1h2.8" />
    </svg>
  );
}

/**
 * The frame every public page is drawn in.
 *
 * A server component. Two small islands live in its masthead — the market's rate (Ticker.tsx) and the section being
 * read (NavSpy.tsx); the home page adds its own (the converter, the robot's stage, the deal's scene). Everything else
 * on the public site is plain server-rendered HTML, which keeps it fast on a phone on Indian mobile data and keeps its
 * Content-Security-Policy to one nonce.
 */
export function PublicShell({ children, nonce }: { children: ReactNode; nonce?: string | undefined }) {
  const app = appOrigin();
  // The supplied mark is 511px square; it is served resized to the 32px it is shown at (and twice that for dense
  // screens), never redrawn. Props only — no client component — so the shell still ships no script of its own.
  const { props: markProps } = getImageProps({ src: mark, alt: '', width: 32, height: 32 });
  const contacts = siteContacts();
  // The home page's sections, reached from any page. Every link leads somewhere that exists; an address that is
  // not configured is left out rather than drawn as a placeholder (server/site.ts).
  const { links, groups } = FOOTER;
  const product: FooterLink[] = [
    { label: links.request, href: `${app}${CLOSING.cta.appPath}` },
    { label: links.signIn, href: `${app}/sign-in` },
    { label: links.trader, href: `${app}${TRADER_ENTRY.appPath}` },
    { label: links.rate, href: '/#rate' },
    { label: links.flow, href: '/#how-it-works' },
    { label: links.otc, href: '/#otc' },
    { label: links.app, href: APP_PATHS.section },
    // The trader acquisition page: the one address every trader is sent to (migration 0053).
    { label: links.ownDesk, href: TRADERS_PATH },
  ];
  const pages: FooterLink[] = SITE_PAGES.filter((p) => p.path !== '/').map((p) => ({ label: p.h1, href: p.path }));
  const security: FooterLink[] = [
    { label: links.why, href: '/#why' },
    ...(contacts.security ? [{ label: links.securityReport, href: mailto(contacts.security), detail: contacts.security }] : []),
  ];
  // Every account INRP2P runs — Telegram's channels and the CEO, YouTube's two channels, LinkedIn — each with its
  // network's mark and its name there under it, worth reading before the click.
  const follow: FooterLink[] = OWN_ACCOUNTS.map((a) => ({ label: a.label, href: a.url, detail: a.handle, network: a.network }));
  const onboarding = onboardingHref();
  const contact: FooterLink[] = [
    { label: links.onboarding, href: onboarding },
    { label: links.faq, href: '/#faq' },
    ...(contacts.desk ? [{ label: links.deskContact, href: mailto(contacts.desk), detail: contacts.desk }] : []),
  ];
  return (
    <div className={styles.site} data-nonce-present={nonce ? 'yes' : 'no'}>
      {/* The first thing a keyboard reaches: past the masthead, straight to the page. Seen only when focused. */}
      <a className={styles.skip} href="#content">
        Skip to content
      </a>
      <header className={styles.masthead}>
        {/* The workspace's own bar, as a floating glass capsule: the mark, the sections (the one being read carries the
            visor pill, NavSpy.tsx), the market's rate now, and the way in. */}
        <div className={styles.capsule}>
          <Link href="/" className={styles.brand}>
            {/* The supplied mark, as supplied; its circular composition is shown in a circular field. */}
            <img {...markProps} className={styles.brandMark} />
            <span className={styles.brandName}>{SITE_NAME}</span>
          </Link>
          {/* In the order they matter: a narrow bar shows as many as fit, from the first (public.module.css `.nav`). */}
          <nav className={styles.nav} aria-label="Pages" data-nav="">
            <span className={styles.navThumb} aria-hidden="true" />
            {[...NAV.slice(0, 2), { label: OWN_DESK.nav, path: TRADERS_PATH }, ...NAV.slice(2)].map((item) => (
              <Link key={item.path} href={item.path} className={styles.navLink} prefetch={false} data-section={item.path.split('#')[1]}>
                {item.path === APP_PATHS.section ? <PhoneGlyph className={styles.navGlyph} /> : null}
                {item.label}
                {item.path === TRADERS_PATH ? (
                  <span className={styles.navTag} aria-hidden="true">
                    {withTerms(OWN_DESK.navTag)}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
          <div className={styles.tools}>
            <Island>
              <Ticker />
            </Island>
            {/* The way into the workspace. `data-robot-target` lets the home page's robot glance at it. */}
            <a className={styles.entry} href={`${app}${WORKSPACE_ENTRY.appPath}`} data-robot-target="entry">
              <span>
                Open<span className={styles.entryTail}> workspace</span>
              </span>
              <EntryGlyph className={styles.entryGlyph} headClassName={styles.entryHead} />
            </a>
          </div>
        </div>
        <Island>
          <NavSpy />
        </Island>
      </header>

      <main id="content" className={styles.main} tabIndex={-1}>
        {children}
      </main>

      {/* The app (ADR 0035): the iPhone's steps, opened from the home page's app section or the phone banner, and the
          banner itself — the one island the shell carries for it. */}
      <Island>
        <IosSheet appOrigin={app} />
        <AppReach appOrigin={app} />
      </Island>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <Link href="/" className={styles.brand} prefetch={false}>
              <img {...markProps} className={styles.brandMark} />
              <span className={styles.brandName}>{SITE_NAME}</span>
            </Link>
            <p className={styles.footerTagline}>{TAGLINE}</p>
          </div>
          {/* Every published page, so none depends on the masthead to be reachable. */}
          <nav className={styles.footerNav} aria-label="Footer">
            <FooterGroup title={groups.product} links={product} />
            <FooterGroup title={groups.pages} links={pages} wide />
            <FooterGroup title={groups.follow} links={follow} />
            {/* Two short groups share the last column. */}
            <div className={styles.footerStack}>
              <FooterGroup title={groups.security} links={security} />
              <FooterGroup title={groups.contact} links={contact} />
            </div>
          </nav>
        </div>
        <div className={styles.footerBase}>
          <p className={styles.footerNote}>{FOOTER_NOTE}</p>
          <p className={styles.footerNote}>{FOOTER.risk}</p>
          <p className={styles.footerNote}>{FOOTER.marks}</p>
        </div>
        {/* The page's last word, in the robot's own LEDs. */}
        <div className={styles.signature}>
          <LedSign text={SIGN} />
        </div>
      </footer>
    </div>
  );
}
