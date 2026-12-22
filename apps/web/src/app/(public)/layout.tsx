import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { Face } from '../../components/window/Face.tsx';
import { siteMetadata } from './metadata.ts';
import { PublicShell } from './PublicShell.tsx';

export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#f04e23' };

/**
 * The public site (PRODUCT §7.4).
 *
 * It is the one surface with no session, no client data and nothing behind a permission — which is exactly why
 * it needs its own rules rather than the app's. It is indexed (the rest of this build never is), it is rendered
 * on the server — only the home page hydrates, as a few small islands — and everything it says is generated
 * from `src/content/site.ts`, which a test holds to D-07.
 */
export const generateMetadata = (): Promise<Metadata> => siteMetadata();

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-inrp2p-nonce') ?? undefined;
  return (
    <>
      <Face />
      <PublicShell nonce={nonce}>{children}</PublicShell>
    </>
  );
}
