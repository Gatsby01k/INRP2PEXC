import type { CSSProperties } from 'react';
import type { StaticImageData } from 'next/image';
import { Dots } from '../window/Dots.tsx';
import type { Frame } from '../window/OwnWindow.tsx';
import { SignLights } from '../window/Sign.tsx';
import { Window } from '../window/Window.tsx';
import type { Face } from '../window/pictures.ts';
import w from '../window/window.module.css';
import amberOff from './img/amber-off.webp';
import amber from './img/amber.webp';
import blueOff from './img/blue-off.webp';
import blue from './img/blue.webp';
import empty from './img/empty.webp';
import greenOff from './img/green-off.webp';
import green from './img/green.webp';
import pinkOff from './img/pink-off.webp';
import pink from './img/pink.webp';
import wideAmberOff from './img/wide-amber-off.webp';
import wideAmber from './img/wide-amber.webp';
import wideBlueOff from './img/wide-blue-off.webp';
import wideBlue from './img/wide-blue.webp';
import wideEmpty from './img/wide-empty.webp';
import wideGreenOff from './img/wide-green-off.webp';
import wideGreen from './img/wide-green.webp';
import widePinkOff from './img/wide-pink-off.webp';
import widePink from './img/wide-pink.webp';
import { Shutter } from './Shutter.tsx';
import d from './door.module.css';

/** How far a window's shutter is down: closed, low enough to read what is painted on it, half up as a shop is before it opens, nearly up, and gone. */
export const DOWN = { closed: 1, name: 0.66, half: 0.42, lifted: 0.2, open: 0 } as const;

interface Cut {
  readonly phone: StaticImageData;
  readonly wide: StaticImageData;
}
const EMPTY: Cut = { phone: empty, wide: wideEmpty };
/** A trader's window as its clients see it from the counter, in the desk's own colour (`OwnWindow.tsx`), and the ink of its shutter. */
const OWN: Record<Exclude<Frame, 'orange'>, { readonly smile: Cut; readonly off: Cut; readonly ink: string }> = {
  blue: { smile: { phone: blue, wide: wideBlue }, off: { phone: blueOff, wide: wideBlueOff }, ink: '#1f5fe0' },
  amber: { smile: { phone: amber, wide: wideAmber }, off: { phone: amberOff, wide: wideAmberOff }, ink: '#a35c00' },
  pink: { smile: { phone: pink, wide: widePink }, off: { phone: pinkOff, wide: widePinkOff }, ink: '#c8155f' },
  green: { smile: { phone: green, wide: wideGreen }, off: { phone: greenOff, wide: wideGreenOff }, ink: '#0b7a45' },
};

/**
 * The window as somebody walking up to it sees it, with its shutter. `frame` is whose it is: INRP2P's own orange, or the
 * colour of a trader's desk, with the trader's name in lights over it (`name`). `vacant` is a window nobody has opened
 * yet: it stands empty.
 */
export function Shopfront({
  frame = 'orange',
  name,
  vacant = false,
  face = 'smile',
  words = null,
  inKit = false,
  down = DOWN.open,
  paint = 'INRP2P',
  keys = false,
}: {
  frame?: Frame;
  name?: string;
  vacant?: boolean;
  /** Bhai's face, at INRP2P's own window. */
  face?: Face;
  /** What his visor says instead, in dots: the time left, a question. */
  words?: string | null;
  inKit?: boolean;
  /** 0 rolled up, 1 on the counter. */
  down?: number;
  paint?: string;
  /** On a phone the way back and the language stand over the window's corners (`_window/Board.tsx`): the sign makes room for them. */
  keys?: boolean;
}) {
  return (
    <div className={d.front} data-named={name ? '' : undefined} data-keys={keys || undefined} style={{ '--down': down } as CSSProperties}>
      {name ? (
        <p className={d.name}>
          <SignLights text={name} />
        </p>
      ) : null}
      <div className={d.opening} aria-hidden="true">
        {frame === 'orange' ? <Window face={face} words={words} inKit={inKit} /> : <OwnFrom frame={frame} vacant={vacant} words={words} />}
        <Shutter paint={paint} ink={frame === 'orange' ? '#d8401a' : OWN[frame].ink} logo={frame === 'orange' && paint === 'INRP2P'} middle={paint !== 'INRP2P' && down === DOWN.closed} />
      </div>
    </div>
  );
}

function OwnFrom({ frame, vacant, words }: { frame: keyof typeof OWN; vacant: boolean; words: string | null }) {
  const { smile, off } = OWN[frame];
  return (
    <div className={w.window}>
      <div className={w.sill} />
      {vacant ? <Picture of={EMPTY} /> : <Picture of={words ? off : smile} />}
      {words && !vacant ? (
        <div className={w.visor} data-on="">
          <Dots text={words} cols={26} rows={16} unlit />
        </div>
      ) : null}
    </div>
  );
}

function Picture({ of }: { of: Cut }) {
  return (
    <picture className={w.pic} data-on="">
      <source media="(min-width: 640px)" srcSet={of.wide.src} width={900} height={380} />
      <img src={of.phone.src} width={390} height={200} alt="" decoding="async" fetchPriority="high" />
    </picture>
  );
}
