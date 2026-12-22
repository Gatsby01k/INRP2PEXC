'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DealsIcon, DesksIcon, ExchangeIcon, HistoryIcon, ShieldIcon, UserIcon, UsersIcon, WalletIcon, WindowIcon } from './_workspace/icons.tsx';
import styles from './shell.module.css';

export interface ClientNavEntry {
  readonly href: string;
  readonly label: string;
  /** The one word a bar has room for; the list beside Bhai's window writes the full name. */
  readonly short?: string;
  /** Only in the phone's tab bar, where a trader's orders and reserve are a thumb away (on a desk they are on the page). */
  readonly phone?: boolean;
}

/** The glyph over each section's word in the phone's bar. */
const ICONS: Record<string, typeof ExchangeIcon> = {
  '/exchange': ExchangeIcon,
  '/history': HistoryIcon,
  '/destinations': WalletIcon,
  '/desk': WindowIcon,
  '/desks': DesksIcon,
  '/traders': UsersIcon,
  '/traders/orders': DealsIcon,
  '/traders/reserve': ShieldIcon,
  '/open-account': UserIcon,
};

/**
 * The workspace's sections: ask for a price, look back, see where money may land, and — for a client that provides
 * capacity — Traders. A deal's own page belongs to Sell and buy, where it was opened and where the way back from it
 * leads; a trader's order pages belong to Traders; Account belongs to nothing in the row. They are printed down the
 * wall on a computer and stand under the thumb on a phone; the one you are in is white there, black here.
 */
export function ClientNav({ entries, label = 'Sections' }: { entries: readonly ClientNavEntry[]; label?: string }) {
  const pathname = usePathname();
  const section = /^\/(trades|deals)\//.test(pathname) ? '/exchange' : pathname;
  // The most particular section wins: an order's page is Orders' where Orders is in the bar, Traders' otherwise.
  const within = (href: string) => section === href || section.startsWith(`${href}/`);
  const mine = entries.filter((e) => within(e.href)).sort((a, b) => b.href.length - a.href.length);
  const page = mine[0]?.href;
  // An entry only the phone's bar carries is not on the wall of a computer: there the section it belongs to is marked.
  const wall = mine.find((e) => !e.phone)?.href;
  return (
    <nav className={styles.nav} aria-label={label}>
      {entries.map((e) => {
        const Icon = ICONS[e.href];
        return (
          <Link
            key={e.href}
            href={e.href}
            className={styles.navItem}
            aria-label={e.label}
            data-short={e.short ?? e.label}
            data-phone={e.phone || undefined}
            {...(e.href === page ? { 'aria-current': 'page' as const } : e.href === wall ? { 'aria-current': 'true' as const } : {})}
          >
            {Icon ? <Icon className={styles.navIcon} /> : null}
            <span className={styles.navText}>{e.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
