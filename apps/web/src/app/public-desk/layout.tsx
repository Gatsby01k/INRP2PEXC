import type { Viewport } from 'next';
import type { ReactNode } from 'react';
import { Face } from '../../components/window/Face.tsx';

export const viewport: Viewport = { themeColor: '#f04e23' };

/** A desk's own page, `inrp2p.com/<handle>`: on the site's host and wall, without the site's menu and foot. */
export default function PublicDeskLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Face />
      {children}
    </>
  );
}
