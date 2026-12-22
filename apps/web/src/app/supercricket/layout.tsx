import type { Viewport } from 'next';
import type { ReactNode } from 'react';
import { Face } from '../../components/window/Face.tsx';

export const viewport: Viewport = { themeColor: '#f04e23' };

/** The game's pages on the app's host: open to anybody, so outside the workspace's own frame. */
export default function SuperCricketLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Face />
      {children}
    </>
  );
}
