import type { ReactNode } from 'react';
import { ROOM } from '../../../components/window/over.ts';
import w from '../../../components/window/window.module.css';
import { PARTNERS_PAGE } from '../../../content/partners.ts';
import { ABOUT_PATH, FOOTER, SITE_NAME, SOCIAL } from '../../../content/site.ts';
import { TRADERS_PAGE } from '../../../content/traders.ts';
import { TRADERS_PATH } from '../../../server/surface.ts';
import { FootAccounts, SiteFoot } from '../../(public)/_site/SiteFoot.tsx';
import { SiteTop } from '../../(public)/_site/SiteTop.tsx';
import f from '../../(public)/_site/site.module.css';
import { ACCOUNTS } from '../_traders/TradersShell.tsx';
import t from '../_traders/traders.module.css';

/**
 * The frame of `inrp2p.com/partners` (ADR 0052): the site's wall and its bar, with the partner page's own sections, the
 * way to the trader page for whoever would rather open an exchange themselves and to the exchange for whoever came for a
 * deal of their own, and one call to action: the request.
 */
export function PartnersShell({ children }: { children: ReactNode }) {
  const { masthead, footer } = PARTNERS_PAGE;
  const { clients, clientsLink } = TRADERS_PAGE.footer;
  return (
    <div className={`${ROOM} ${f.site}`} data-partners-page="">
      <a className={f.skip} href="#content">
        Skip to content
      </a>
      <SiteTop room={masthead.tag} brandHref="#content" brandLabel={`${SITE_NAME} ${masthead.tag}`} links={masthead.nav.map((n) => ({ label: n.label, href: `#${n.anchor}` }))} linksLabel="Sections">
        <a className={f.tool} href={TRADERS_PATH}>
          {masthead.traders}
        </a>
        <a className={`${w.key} ${t.topKey}`} data-tone="black" data-size="sm" href="#request">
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
              {footer.traders} <a href={TRADERS_PATH}>{footer.tradersLink}</a>
            </span>{' '}
            <span>
              {clients} <a href="/">{clientsLink}</a>
            </span>{' '}
            <a href={ABOUT_PATH}>{FOOTER.links.about}</a>
          </>
        }
      >
        <FootAccounts title={SOCIAL.title} accounts={ACCOUNTS} />
      </SiteFoot>
    </div>
  );
}
