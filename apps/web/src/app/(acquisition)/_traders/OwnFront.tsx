import type { StaticImageData } from 'next/image';
import { Dots } from '../../../components/window/Dots.tsx';
import type { Frame } from '../../../components/window/OwnWindow.tsx';
import amber from '../../../components/window/img/own-amber.webp';
import blueOff from '../../../components/window/img/own-blue-off.webp';
import green from '../../../components/window/img/own-green.webp';
import orange from '../../../components/window/img/own-orange.webp';
import pinkOff from '../../../components/window/img/own-pink-off.webp';
import t from './traders.module.css';

/** Bhai smiling, or his visor dark where the page lights words on it. */
const PICTURE: Record<Frame, StaticImageData> = { amber, green, orange, blue: blueOff, pink: pinkOff };

/**
 * A trader's window as it stands further down the page: the kit's picture (`OwnWindow`), fetched only when somebody gets
 * there. `words` go on Bhai's visor in dots, one line or two.
 */
export function OwnFront({ frame, words, className }: { frame: Frame; words?: string | readonly [string, string]; className?: string | undefined }) {
  const lines = typeof words === 'string' ? [words] : (words ?? []);
  return (
    <div className={`${t.front} ${className ?? ''}`} aria-hidden="true">
      <img src={PICTURE[frame].src} width={768} height={513} alt="" loading="lazy" decoding="async" />
      {lines.length > 0 ? (
        <div className={t.visor}>
          {lines.map((line) => (
            <Dots key={line} text={line} cols={lines.length > 1 ? 31 : 26} rows={lines.length > 1 ? 11 : 16} unlit />
          ))}
        </div>
      ) : null}
    </div>
  );
}
