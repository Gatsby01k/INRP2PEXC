'use client';

import { type ReactNode, ViewTransition } from 'react';
import { PAGE_MOVE } from './page-move.ts';

/**
 * Moving between pages, the work settles out and the next page rises in (app.css `.ix-page`) — and that is the only
 * thing this boundary animates. The class is keyed by the move's transition type, so everything else inside it is
 * shown the frame it arrives:
 *
 * - a full load. The page hydrates and streams in under transitions of React's own; animated, each of them took the
 *   whole page through a view transition right after its first paint — a third of a second in which it was a picture
 *   that takes no taps, and seconds when the browser was slow to capture it (the transition waits up to four);
 * - a page arriving into its loading shape (ADR 0021 §4.5). The click has already drawn the move; a second one for the
 *   answer had the page leave and rise twice;
 * - anything a page changes in a transition of its own, a refresh after an action among them: the whole page left and
 *   rose again for a figure that changed.
 */
const MOVE = { [PAGE_MOVE]: 'ix-page', default: 'none' };

export function PageTransition({ children }: { children: ReactNode }) {
  return <ViewTransition default={MOVE}>{children}</ViewTransition>;
}
