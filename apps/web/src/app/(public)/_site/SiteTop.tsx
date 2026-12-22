import type { ReactNode } from 'react';
import Link from 'next/link';
import { MarkSign } from '../../../components/window/Stamp.tsx';
import s from './site.module.css';

/** One word of the bar: a part of a page, and — beside the traders' — what they earn, on a price label. */
export interface TopLink {
  readonly label: string;
  readonly href: string;
  readonly tag?: string;
}

/**
 * Over every page of the site, as over the home page's window: whose it is, the parts there are to go to (on a computer),
 * and at the right the way in. In the order they matter: a narrow bar shows as many of its links as fit, from the first.
 */
export function SiteTop({ room, brandHref = '/', brandLabel, links, linksLabel, children }: { room?: string; brandHref?: string; brandLabel?: string; links: readonly TopLink[]; linksLabel: string; children?: ReactNode }) {
  return (
    <header className={s.top}>
      <Link href={brandHref} className={s.brand} prefetch={false} aria-label={brandLabel}>
        <MarkSign />
        INRP2P
        {room ? <span className={s.room}>{room}</span> : <span className="ix-visually-hidden"> Exchange</span>}
      </Link>
      {links.length > 0 ? (
        <nav className={s.nav} aria-label={linksLabel}>
          {links.map((l) =>
            l.href.startsWith('#') ? (
              <a key={l.href} href={l.href}>
                {l.label}
              </a>
            ) : (
              <Link key={l.href} href={l.href} prefetch={false}>
                {l.label}
                {l.tag ? (
                  <span className={s.tag} aria-hidden="true">
                    {l.tag}
                  </span>
                ) : null}
              </Link>
            ),
          )}
        </nav>
      ) : null}
      <div className={s.tools}>{children}</div>
    </header>
  );
}
