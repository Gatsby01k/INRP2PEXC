import type { ReactNode } from 'react';
import { Island } from '../../components/Island.tsx';
import { ROOM } from '../../components/window/over.ts';
import { ABOUT_PATH, APP_PATHS, FOOTER, GUIDE_PAGES, NAV, OWN_ACCOUNTS, OWN_DESK, TRADER_ENTRY, WORKSPACE_ENTRY, withTerms } from '../../content/site.ts';
import { appOrigin, mailto, onboardingHref, siteContacts } from '../../server/site.ts';
import { PARTNERS_PATH, TRADERS_PATH } from '../../server/surface.ts';
import { AppReach } from './_landing/app/AppReach.tsx';
import { IosSheet } from './_landing/app/IosSheet.tsx';
import { RateBoard } from './_site/RateBoard.tsx';
import { FootAccounts, FootGroup, FootGuides, type FootLink, FootStack, SiteFoot } from './_site/SiteFoot.tsx';
import { SiteTop } from './_site/SiteTop.tsx';
import s from './_site/site.module.css';

/**
 * The frame every public page is drawn in: the home page's wall, its bar and its small print.
 *
 * A server component. One small island lives in its bar — the market's rate (`_site/RateBoard.tsx`). Everything else in
 * it is plain server-rendered HTML, which keeps it fast on a phone on Indian mobile data and keeps its
 * Content-Security-Policy to one nonce. The home page is not drawn in it: Bhai's window there has its own top and foot
 * (`(home)/_home/HomeParts.tsx`), in the languages of the page.
 */
export function PublicShell({ children, nonce }: { children: ReactNode; nonce?: string | undefined }) {
  const app = appOrigin();
  const contacts = siteContacts();
  const workspace = `${app}${WORKSPACE_ENTRY.appPath}`;
  // The home page's sections, reached from any page. Every link leads somewhere that exists; an address that is
  // not configured is left out rather than drawn as a placeholder (server/site.ts).
  const { links, groups } = FOOTER;
  const product: FootLink[] = [
    { label: links.request, href: workspace },
    { label: links.signIn, href: `${app}/sign-in` },
    { label: links.trader, href: `${app}${TRADER_ENTRY.appPath}` },
    { label: links.rate, href: '/#rate' },
    { label: links.flow, href: '/#how-it-works' },
    { label: links.otc, href: '/#otc' },
    { label: links.app, href: APP_PATHS.section },
    // The trader acquisition page: the one address every trader is sent to (migration 0053).
    { label: links.ownDesk, href: TRADERS_PATH },
    // The partner page (ADR 0052): an OTC desk, a liquidity provider or a payment business is sent there.
    { label: links.partners, href: PARTNERS_PATH },
  ];
  const pages: FootLink[] = GUIDE_PAGES.map((p) => ({ label: withTerms(p.h1), href: p.path }));
  const security: FootLink[] = [
    { label: links.about, href: ABOUT_PATH },
    { label: links.why, href: '/#why' },
    ...(contacts.security ? [{ label: links.securityReport, href: mailto(contacts.security), detail: contacts.security }] : []),
  ];
  const contact: FootLink[] = [
    { label: links.onboarding, href: onboardingHref() },
    { label: links.faq, href: '/#faq' },
    ...(contacts.desk ? [{ label: links.deskContact, href: mailto(contacts.desk), detail: contacts.desk }] : []),
  ];
  // In the order they matter: a narrow bar shows as many as fit, from the first.
  const nav = [...NAV.slice(0, 2), { label: OWN_DESK.nav, path: TRADERS_PATH, tag: withTerms(OWN_DESK.navTag) }, ...NAV.slice(2)];
  return (
    <div className={`${ROOM} ${s.site}`} data-nonce-present={nonce ? 'yes' : 'no'}>
      {/* The first thing a keyboard reaches: past the bar, straight to the page. Seen only when focused. */}
      <a className={s.skip} href="#content">
        Skip to content
      </a>
      <SiteTop links={nav.map((n) => ({ ...n, href: n.path }))} linksLabel="Pages">
        <Island>
          <RateBoard />
        </Island>
        <a className={s.tool} href={workspace}>
          {WORKSPACE_ENTRY.label}
        </a>
      </SiteTop>

      <main id="content" className={s.main} tabIndex={-1}>
        {children}
      </main>

      {/* The app (ADR 0035): the iPhone's steps, opened from the phone's slip, and the slip itself. */}
      <Island>
        <IosSheet appOrigin={app} />
        <AppReach appOrigin={app} />
      </Island>

      {/* Every published page, so none depends on the bar to be reachable. */}
      <SiteFoot>
        <FootGuides title={groups.pages} links={pages} />
        <FootGroup title={groups.product} links={product} pair />
        <FootAccounts title={groups.follow} accounts={OWN_ACCOUNTS} />
        {/* Two short groups share the last column. */}
        <FootStack>
          <FootGroup title={groups.security} links={security} />
          <FootGroup title={groups.contact} links={contact} />
        </FootStack>
      </SiteFoot>
    </div>
  );
}
