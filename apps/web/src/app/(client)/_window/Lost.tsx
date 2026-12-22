'use client';

import dynamic from 'next/dynamic';

/**
 * The workspace's "not here" page, fetched only when there is one to show. Next sends `not-found.tsx` inside every page
 * it could stand in for, so what it draws would otherwise travel with the exchange, the passbook and every deal.
 */
export const Lost = dynamic(() => import('./LostPage.tsx').then((m) => m.LostPage));
