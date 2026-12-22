import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Face } from '../../components/window/Face.tsx';
import { SITE_NAME } from '../../content/site.ts';
import { publicOrigin } from '../../server/site.ts';

export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#f04e23' };

/**
 * Campaign pages on the public host (migration 0053): `inrp2p.com/traders`, served from `/lp/traders`, and `/partners`.
 *
 * They are the public site's in everything a crawler and a link preview see (indexed, the same origin, the same card
 * metadata) and stand on its wall, but not under its menu: a campaign's visitor gets a funnel, not the site's navigation,
 * so each page has a bar and a foot of its own (`_traders/TradersShell.tsx`, `_partners/PartnersShell.tsx`).
 */
export async function generateMetadata(): Promise<Metadata> {
  const origin = await publicOrigin();
  return {
    metadataBase: new URL(origin),
    robots: { index: true, follow: true },
    openGraph: { siteName: SITE_NAME, type: 'website', locale: 'en_IN' },
  };
}

export default function AcquisitionLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Face />
      {children}
    </>
  );
}
