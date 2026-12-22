import { dayOf } from '@inrp2p/robot/super-over';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import { pageNow } from '../../../server/page-now.ts';
import { matchOn } from '../_play/match.ts';
import shell from '../shell.module.css';
import b from './board.module.css';

/**
 * The window between a tap and the server's answer: Bhai at it, and the slip not written yet. Going from one slip to the
 * next on a slow line stays at one window, instead of passing through the workspace's grey placeholders. `corner` is a
 * deal's page, which has no bar over the window on a phone.
 */
export function Blank({ corner = false }: { corner?: boolean }) {
  return (
    <main className={`${w.wall} ${b.board}`} data-window="" aria-busy="true" aria-label="Loading">
      <Window inKit={matchOn(dayOf(pageNow())) !== null} />
      {corner ? <div className={b.corner} data-corner="" /> : null}
      <div className={b.middle}>
        <div className={`${w.slip} ${b.blank}`}>
          <span className={w.zig} />
        </div>
      </div>
    </main>
  );
}

/** The same for a page of papers: the sign unlit over the ledge, and the first paper with nothing on its lines. */
export function BlankPapers() {
  return (
    <>
      <div className={shell.pageHead} aria-hidden="true">
        <div className={shell.sign} />
      </div>
      <main className={shell.main} aria-busy="true" aria-label="Loading">
        <div className={`${shell.card} ${b.blankPaper}`} />
      </main>
    </>
  );
}
