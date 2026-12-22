import type { ReactNode } from 'react';
import { type Frame, OwnWindow, frameOf } from '../../../components/window/OwnWindow.tsx';
import { Sign } from '../../../components/window/Sign.tsx';
import g from '../../../components/window/sign.module.css';
import { PAGE_HEAD_ID } from '../_workspace/PageHead.tsx';
import f from './front.module.css';

/**
 * The front of a trader's own window (DECISIONS D-47), at the top of Traders and of the desk's Today: its name in lights
 * over the window, the shutter up or down, what is happening in one sentence on the wall, and its two prices on the black
 * board. The page's papers hang from the counter under it, and a desk's sections stand in the counter's rail.
 *
 * A phone has the number and the switch over the sign, and the board under the counter; the sentence is left out there
 * when a slip under the window already says it (`told`). Over a form (`slim`) a phone keeps the sign, the counter and the
 * board: what is typed is what is lit, and the form starts on the first screen. `keys` is what fits beside the number up
 * there, a switch or a short key; `cta` is the page's one large key, always under the sentence.
 */
export function OwnFront({
  title,
  name,
  deskNo,
  frame = frameOf(deskNo),
  shut,
  words,
  says,
  sub,
  told = false,
  slim = false,
  keys,
  cta,
  tag,
  board,
  rail,
}: {
  /** The page's own name: the heading a reader hears, when the sign carries another. */
  title: string;
  name: string;
  deskNo: number | null;
  /** The enamel of its frame, where it does not follow from the desk's number. */
  frame?: Frame;
  shut: boolean;
  words?: string | null;
  says: ReactNode;
  sub?: ReactNode;
  told?: boolean;
  slim?: boolean;
  keys?: ReactNode;
  cta?: ReactNode;
  tag?: ReactNode;
  board?: ReactNode;
  rail?: ReactNode;
}) {
  return (
    <header id={PAGE_HEAD_ID} className={f.front} data-told={told || undefined} data-slim={slim || undefined} data-board={board ? '' : undefined}>
      {title === name ? null : <h1 className="ix-visually-hidden">{title}</h1>}
      <div className={f.sign}>
        <Sign name={name} as={title === name ? 'h1' : 'p'} />
      </div>
      <OwnWindow frame={frame} shut={shut} words={words ?? null} className={f.window} />
      <div className={f.words}>
        {deskNo !== null || tag ? (
          <p className={f.no} data-wall="">
            {deskNo === null ? tag : `Desk №${deskNo}`}
            {deskNo !== null && tag ? <span>{tag}</span> : null}
          </p>
        ) : null}
        <h2 className={f.says}>{says}</h2>
        {sub ? <div className={f.sub}>{sub}</div> : null}
        {keys ? <div className={f.keys}>{keys}</div> : null}
        {cta ? <div className={f.cta}>{cta}</div> : null}
      </div>
      {board ? <div className={f.board}>{board}</div> : null}
      <div className={`${g.counter} ${f.counter}`}>{rail}</div>
    </header>
  );
}
