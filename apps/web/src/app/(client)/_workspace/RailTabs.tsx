'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import g from '../../../components/window/sign.module.css';

export interface RailTab {
  readonly href: string;
  readonly label: string;
  /** How many things are behind the label; `counts` says of what, for whoever does not see it. */
  readonly count?: number;
  readonly counts?: string;
}

/**
 * The sections of a counter as the labels in the rail of its ledge: the one you are on is the paper label. Where the
 * rail is longer than a phone, that label is brought into sight.
 */
export function RailTabs({ label, tabs, current }: { label: string; tabs: readonly RailTab[]; current: string }) {
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = rail.current;
    const on = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [current]);
  return (
    <nav ref={rail} className={g.rail} aria-label={label}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} {...(t.href === current ? { 'aria-current': 'page' as const } : {})}>
          {t.label}
          {t.count ? <b {...(t.counts ? { 'aria-label': `${t.count} ${t.counts}` } : {})}>{t.count}</b> : null}
        </Link>
      ))}
    </nav>
  );
}
