import type { ReactNode } from 'react';
import { ROOM } from '../../../components/window/over.ts';
import w from '../../../components/window/window.module.css';
import { ABOUT_PATH, FOOTER, type OwnAccount, SITE_NAME, SOCIAL, TELEGRAM, telegramAccount } from '../../../content/site.ts';
import { TRADERS_PAGE } from '../../../content/traders.ts';
import type { Segment } from '../../../server/acquisition.ts';
import { FootAccounts, SiteFoot } from '../../(public)/_site/SiteFoot.tsx';
import { SiteTop } from '../../(public)/_site/SiteTop.tsx';
import f from '../../(public)/_site/site.module.css';
import { TradersIsland } from './TradersIsland.tsx';
import t from './traders.module.css';

/**
 * Where a click on one of INRP2P's accounts came from, as the desk reads it (`data-contact`). Telegram's keep the names
 * they have always had; YouTube's are told apart by their handle.
 */
export function contactOf(a: OwnAccount): string {
  if (a.network === 'linkedin') return 'footer_linkedin';
  const name = a.handle.replace(/^@/, '').toLowerCase();
  return a.network === 'telegram' ? `footer_${name}` : `footer_${a.network}_${name}`;
}

/** The CEO first — a trader's question goes straight to the person in charge — then the channels, YouTube and LinkedIn. */
export const ACCOUNTS: readonly OwnAccount[] = [...[TELEGRAM.ceo, ...TELEGRAM.channels].map(telegramAccount), ...SOCIAL.accounts];

/**
 * The frame of `inrp2p.com/traders`: the site's wall and its bar, but a funnel's, not a site's — the page's own sections
 * in the bar, a sign-in for traders who already have an exchange (it opens their Traders screen in the workspace, which is
 * where `inrp2p.com/traders` used to send everyone), and the one way in. The foot keeps only what a trader needs:
 * INRP2P's accounts — Telegram, YouTube, LinkedIn — who runs it, the way to the client site, and the site's honest notes.
 */
export function TradersShell({
  segment,
  chosen,
  entryHref,
  signInHref,
  open = false,
  children,
}: {
  segment: Segment;
  /** Whether the visitor chose the side (or their link named it), rather than being shown the first one. */
  chosen: boolean;
  entryHref: string;
  signInHref: string;
  /** ADR 0040: the programme asks for no Security Reserve to start — the note beside the sticky way in says so. */
  open?: boolean;
  children: ReactNode;
}) {
  const { masthead, footer } = TRADERS_PAGE;
  const sticky = open ? { ...TRADERS_PAGE.sticky, note: TRADERS_PAGE.open.stickyNote } : TRADERS_PAGE.sticky;
  return (
    <div className={`${ROOM} ${f.site} ${t.page}`} data-traders-page="" data-for={segment} {...(chosen ? { 'data-for-chosen': '' } : {})} data-sticky="off">
      <a className={f.skip} href="#content">
        Skip to content
      </a>
      <SiteTop room={masthead.tag} brandHref="#content" brandLabel={`${SITE_NAME} ${masthead.tag}`} links={masthead.nav.map((n) => ({ label: n.label, href: `#${n.anchor}` }))} linksLabel="Sections">
        <a className={f.tool} href={signInHref} data-signin="masthead">
          <span className={f.toolLong}>{masthead.signInLong}</span>
          <span className={f.toolShort}>{masthead.signIn}</span>
        </a>
        <a className={`${w.key} ${t.topKey}`} data-tone="black" data-size="sm" href={entryHref} data-cta="masthead">
          {masthead.cta}
        </a>
      </SiteTop>

      <main id="content" className={f.main} tabIndex={-1}>
        {children}
      </main>

      <SiteFoot
        short
        label={SOCIAL.title}
        line={
          <>
            <span>
              {footer.clients} <a href="/">{footer.clientsLink}</a>
            </span>{' '}
            <a href={ABOUT_PATH}>{FOOTER.links.about}</a>{' '}
            <a href={signInHref} data-signin="footer">
              {masthead.signInLong}
            </a>
          </>
        }
      >
        <FootAccounts title={SOCIAL.title} accounts={ACCOUNTS} contactOf={contactOf} />
      </SiteFoot>

      {/* Inert until the island shows it, so a keyboard never lands on a button that is off the screen. */}
      <div className={t.sticky} data-sticky-bar="" inert>
        <a className={w.key} data-tone="black" data-size="md" href={entryHref} data-cta="sticky">
          {sticky.cta}
        </a>
        <span>{sticky.note}</span>
      </div>
      <TradersIsland />
    </div>
  );
}
