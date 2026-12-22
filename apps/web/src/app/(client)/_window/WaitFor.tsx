'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Which page is being waited for. One boundary holds every page of the workspace, and only the address says whether what
 * comes is the window: a boundary of the page's own would come from the server too late, after a flash of this one.
 */
export function WaitFor({ exchange, deal, children }: { exchange: ReactNode; deal: ReactNode; children: ReactNode }) {
  const path = usePathname();
  if (path === '/exchange') return exchange;
  return /^\/(deals|trades)\//.test(path) ? deal : children;
}
