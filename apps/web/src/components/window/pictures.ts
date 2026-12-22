import type { StaticImageData } from 'next/image';
import down from './img/window-down.webp';
import kitDown from './img/window-kit-down.webp';
import kitLove from './img/window-kit-love.webp';
import kitOff from './img/window-kit-off.webp';
import kit from './img/window-kit.webp';
import love from './img/window-love.webp';
import off from './img/window-off.webp';
import smile from './img/window-smile.webp';
import wideDown from './img/window-wide-down.webp';
import wideKitDown from './img/window-wide-kit-down.webp';
import wideKitLove from './img/window-wide-kit-love.webp';
import wideKitOff from './img/window-wide-kit-off.webp';
import wideKit from './img/window-wide-kit.webp';
import wideLove from './img/window-wide-love.webp';
import wideOff from './img/window-wide-off.webp';
import wideSmile from './img/window-wide-smile.webp';

/**
 * Bhai at his window, rendered from his own model (the same figure the site and the app have always shown): a phone's
 * cut and a computer's, with a clear background, in every face a deal needs. `off` is the visor dark, for words in dots
 * over it. On India's match days he wears the kit.
 */
export type Face = 'smile' | 'off' | 'down' | 'love';

export interface WindowPicture {
  readonly phone: StaticImageData;
  readonly wide: StaticImageData;
}

const FACES: Record<Face, WindowPicture> = {
  smile: { phone: smile, wide: wideSmile },
  off: { phone: off, wide: wideOff },
  down: { phone: down, wide: wideDown },
  love: { phone: love, wide: wideLove },
};
const KIT: Record<Face, WindowPicture> = {
  smile: { phone: kit, wide: wideKit },
  off: { phone: kitOff, wide: wideKitOff },
  down: { phone: kitDown, wide: wideKitDown },
  love: { phone: kitLove, wide: wideKitLove },
};

export const pictureOf = (face: Face, inKit: boolean): WindowPicture => (inKit ? KIT : FACES)[face];
