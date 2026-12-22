'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/** The pages Bhai's window is on. A deal's own page is one too, and a trader's window, each with a way back over its corner. */
const WINDOWS: ReadonlySet<string> = new Set(['/exchange', '/history', '/destinations', '/notifications', '/account', '/account/team', '/invite', '/open-account', '/robot']);

/**
 * Which page is being waited for. One boundary holds every page of the workspace, and only the address says whether what
 * comes is the window: a boundary of the page's own would come from the server too late, after a flash of this one.
 */
export function WaitFor({ exchange, deal, children }: { exchange: ReactNode; deal: ReactNode; children: ReactNode }) {
  const path = usePathname();
  if (WINDOWS.has(path)) return exchange;
  return /^\/(deals|trades|desks)\//.test(path) ? deal : children;
}
