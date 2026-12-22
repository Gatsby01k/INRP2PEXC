'use client';

import { usePathname } from 'next/navigation';
import { RailTabs } from '../../_workspace/RailTabs.tsx';

const TABS = [
  { href: '/desk', label: 'Today' },
  { href: '/desk/deals', label: 'Deals' },
  { href: '/desk/prices', label: 'Prices' },
  { href: '/desk/clients', label: 'Clients' },
  { href: '/desk/team', label: 'Team' },
  { href: '/desk/settings', label: 'Page' },
] as const;

/** The desk's sections in the rail. A deal's own page belongs to Deals. `waiting` counts, on Today, the deals that wait for the desk. */
export function DeskTabs({ waiting = 0 }: { waiting?: number }) {
  const pathname = usePathname();
  const current = TABS.find((t) => t.href !== '/desk' && (pathname === t.href || pathname.startsWith(`${t.href}/`)))?.href ?? '/desk';
  return <RailTabs label="Desk sections" current={current} tabs={TABS.map((t) => (t.href === '/desk' && waiting > 0 ? { ...t, count: waiting, counts: 'waiting on you' } : t))} />;
}
