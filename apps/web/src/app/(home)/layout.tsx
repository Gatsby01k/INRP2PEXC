import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Face } from '../../components/window/Face.tsx';
import { siteMetadata } from '../(public)/metadata.ts';

export const dynamic = 'force-dynamic';

/**
 * The home page's own frame (DECISIONS D-47). It is the public site like every page beside it — the same host, the same
 * rules for its words, the same metadata — and it is drawn as the window, not in the guides' masthead, so it carries
 * none of their styles, faces or scripts.
 */
export const generateMetadata = (): Promise<Metadata> => siteMetadata();

export default function HomeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Face />
      {children}
    </>
  );
}
