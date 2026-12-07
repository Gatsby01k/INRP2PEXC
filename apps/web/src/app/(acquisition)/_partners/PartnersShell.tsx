import type { ReactNode } from 'react';
import { getImageProps } from 'next/image';
import mark from '../../../../../../brand/inrp2p-mark.png';
import { FOOTER, FOOTER_NOTE, SITE_NAME, SOCIAL, TELEGRAM, telegramAccount } from '../../../content/site.ts';
import { PARTNERS_PAGE } from '../../../content/partners.ts';
import { TRADERS_PATH } from '../../../server/surface.ts';
import { NetworkIcon } from '../../(public)/_landing/icons.tsx';
import { NavSpy } from '../../(public)/_landing/NavSpy.tsx';
import { Ticker } from '../../(public)/_landing/Ticker.tsx';
import pub from '../../(public)/public.module.css';
import { Glyph } from '../_traders/glyphs.tsx';
import traders from '../_traders/traders.module.css';

/**
 * The frame of `inrp2p.com/partners` (ADR 0052): the trader page's room and capsule — the same site, the same market
 * rate in the bar — with the partner page's own sections, the way to the trader page for whoever would rather open an
 * exchange themselves, and one call to action: the request.
 */
export function PartnersShell({ children }: { children: ReactNode }) {
  const { masthead, footer } = PARTNERS_PAGE;
  const { props: markProps } = getImageProps({ src: mark, alt: '', width: 32, height: 32 });
  const accounts = [...[TELEGRAM.ceo, ...TELEGRAM.channels].map(telegramAccount), ...SOCIAL.accounts];
  return (
    <div className={`${pub.site} ${traders.page}`} data-partners-page="">
      <a className={pub.skip} href="#content">
        Skip to content
      </a>
      <header className={pub.masthead}>
        <div className={pub.capsule}>
          <a href="#content" className={pub.brand} aria-label={`${SITE_NAME} ${masthead.tag}`}>
            <img {...markProps} className={pub.brandMark} />
            <span className={pub.brandName}>{SITE_NAME}</span>
            <span className={traders.brandTag}>{masthead.tag}</span>
          </a>
          <nav className={pub.nav} aria-label="Sections" data-nav="">
            <span className={pub.navThumb} aria-hidden="true" />
            {masthead.nav.map((item) => (
              <a key={item.anchor} href={`#${item.anchor}`} className={pub.navLink} data-section={item.anchor}>
                {item.label}
              </a>
            ))}
          </nav>
          <div className={pub.tools}>
            <Ticker />
            <a className={traders.signIn} href={TRADERS_PATH}>
              {masthead.traders}
            </a>
            <a className={traders.mastCta} href="#request">
              {masthead.cta}
              <Glyph name="arrow" size={16} stroke={2} />
            </a>
          </div>
        </div>
        <NavSpy />
      </header>

      <main id="content" className={pub.main} tabIndex={-1}>
        {children}
      </main>

      <footer className={traders.footer}>
        <div className={traders.footerInner}>
          <div className={traders.footerTop}>
            <a href="/" className={pub.brand}>
              <img {...markProps} className={pub.brandMark} />
              <span className={pub.brandName}>{SITE_NAME}</span>
            </a>
            <p className={traders.footerClients}>
              {footer.traders} <a href={TRADERS_PATH}>{footer.tradersLink} →</a>
            </p>
          </div>
          <ul className={traders.footerLinks}>
            {accounts.map((a) => (
              <li key={a.url}>
                <a href={a.url} target="_blank" rel="noopener noreferrer">
                  <NetworkIcon network={a.network} label={a.label} className={traders.footerMark} /> {a.label} <small>{a.handle}</small>
                </a>
              </li>
            ))}
          </ul>
          <div className={traders.footerNotes}>
            <p className={traders.footerNote}>{FOOTER_NOTE}</p>
            <p className={traders.footerNote}>{FOOTER.risk}</p>
            <p className={traders.footerNote}>{FOOTER.marks}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
