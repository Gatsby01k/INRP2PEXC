import type { ReactNode } from 'react';
import Link from 'next/link';
import { FOOTER, FOOTER_NOTE, type OwnAccount, TAGLINE } from '../../../content/site.ts';
import { NetworkIcon } from '../_landing/icons.tsx';
import s from './site.module.css';

/**
 * One link of the foot. A path on this site goes through `Link` and is not fetched ahead; the client app and a mail
 * address are plain links, because they are somewhere else. `detail` is an address worth reading before it is clicked.
 */
export interface FootLink {
  readonly label: string;
  readonly href: string;
  readonly detail?: string;
}

function FootAnchor({ link }: { link: FootLink }) {
  if (link.href.startsWith('/')) {
    return (
      <Link href={link.href} prefetch={false}>
        {link.label}
      </Link>
    );
  }
  return (
    <a href={link.href}>
      <span>
        {link.label}
        {link.detail ? <small>{link.detail}</small> : null}
      </span>
    </a>
  );
}

/** A short group: its name and its links. `pair` sets them in two columns in the hand. */
export function FootGroup({ title, links, pair = false }: { title: string; links: readonly FootLink[]; pair?: boolean }) {
  if (links.length === 0) return null;
  return (
    <div className={pair ? s.pair : undefined}>
      <h2>{title}</h2>
      <ul>
        {links.map((l) => (
          <li key={l.href}>
            <FootAnchor link={l} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The guides: on a phone folded under their name, on a computer all of them, in two columns. */
export function FootGuides({ title, links }: { title: string; links: readonly FootLink[] }) {
  return (
    <div className={s.guides}>
      <details className={s.fold}>
        <summary>{title}</summary>
        <ul>
          {links.map((l) => (
            <li key={l.href}>
              <FootAnchor link={l} />
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Every account INRP2P runs, each with its network's mark and its name there, opened in a tab of its own. */
export function FootAccounts({ title, accounts, contactOf }: { title: string; accounts: readonly OwnAccount[]; contactOf?: (a: OwnAccount) => string }) {
  return (
    <div className={s.accounts}>
      <h2>{title}</h2>
      <ul>
        {accounts.map((a) => (
          <li key={a.url}>
            <a href={a.url} target="_blank" rel="noopener noreferrer" data-contact={contactOf?.(a)}>
              <NetworkIcon network={a.network} label={a.label} className={s.net} />
              {/* Spaced, so a screen reader is given words rather than "TelegramMessage the CEO@INRP2P_CEO". */}{' '}
              <span>
                {a.label} <small>{a.handle}</small>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const FootStack = ({ children }: { children: ReactNode }) => <div className={s.stack}>{children}</div>;

/**
 * Under every page of the site, on the wall: what INRP2P is in a line, where else to go, and the small print. `short` is
 * the foot of a page with one errand (the traders', the partners'): a line for whoever came for something else, and
 * INRP2P's accounts in a row.
 */
export function SiteFoot({ children, label = 'Footer', line = TAGLINE, short = false }: { children: ReactNode; label?: string; line?: ReactNode; short?: boolean }) {
  return (
    <footer className={s.foot} data-short={short || undefined}>
      <p className={s.tagline}>{line}</p>
      <nav className={s.links} aria-label={label}>
        {children}
      </nav>
      <div className={s.notes}>
        <small>{FOOTER_NOTE}</small>
        <small>{FOOTER.risk}</small>
        <small>{FOOTER.marks}</small>
      </div>
    </footer>
  );
}
