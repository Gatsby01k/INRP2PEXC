import type { StaticImageData } from 'next/image';
import { Dots } from './Dots.tsx';
import amber from './img/own-amber.webp';
import amberOff from './img/own-amber-off.webp';
import blue from './img/own-blue.webp';
import blueOff from './img/own-blue-off.webp';
import green from './img/own-green.webp';
import greenOff from './img/own-green-off.webp';
import orange from './img/own-orange.webp';
import orangeOff from './img/own-orange-off.webp';
import pink from './img/own-pink.webp';
import pinkOff from './img/own-pink-off.webp';
import { type Frame, frameOf } from './frame.ts';
import o from './own.module.css';

export { type Frame, frameOf };

const PICTURES: Record<Frame, { readonly smile: StaticImageData; readonly off: StaticImageData }> = {
  orange: { smile: orange, off: orangeOff },
  blue: { smile: blue, off: blueOff },
  amber: { smile: amber, off: amberOff },
  pink: { smile: pink, off: pinkOff },
  green: { smile: green, off: greenOff },
};

/**
 * A trader's own window (DECISIONS D-47): its frame in the desk's colour, Bhai at work in it, and a shutter that is up
 * while it takes orders and down while it does not. `words` go on Bhai's visor in dots — the time left on what waits.
 * The picture is decoration: what it shows is always written beside it.
 */
export function OwnWindow({ frame, shut = false, words = null, className }: { frame: Frame; shut?: boolean; words?: string | null; className?: string | undefined }) {
  const { smile, off } = PICTURES[frame];
  const lit = words !== null && !shut;
  return (
    <div className={`${o.own} ${className ?? ''}`} data-shut={shut || undefined} aria-hidden="true">
      <img src={(lit ? off : smile).src} width={768} height={513} alt="" decoding="async" fetchPriority="high" />
      {lit ? (
        <div className={o.visor}>
          <Dots text={words} cols={26} rows={16} unlit />
        </div>
      ) : null}
      <div className={o.hole}>
        <div className={o.shutter}>
          <span />
        </div>
      </div>
    </div>
  );
}
