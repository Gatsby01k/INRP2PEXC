'use client';

import { useState } from 'react';
import { Dots } from './Dots.tsx';
import { type Face, pictureOf } from './pictures.ts';
import styles from './window.module.css';

/** The visor's dots: as many as its glass holds at the size they read at. */
const COLS = 26;
const ROWS = 16;

/**
 * Bhai behind his window, looking over the slip. With `words` his visor says them in dots — the time left, a question —
 * and otherwise he makes the `face` the moment calls for. The picture is decoration: whatever he says or shows is also
 * written on the slip.
 *
 * A new face comes in only once its picture has arrived, so he never blinks out between two.
 */
export function Window({ face = 'smile', words, inKit = false, thud = false }: { face?: Face; words?: string | null; inKit?: boolean; thud?: boolean }) {
  const wanted: Face = words ? 'off' : face;
  const [seen, setSeen] = useState<readonly Face[]>([wanted]);
  const [shown, setShown] = useState<Face>(wanted);
  if (!seen.includes(wanted)) setSeen([...seen, wanted]);
  // Going back to a face already here needs no wait for its picture.
  const [ready, setReady] = useState<readonly Face[]>([wanted]);
  if (shown !== wanted && ready.includes(wanted)) setShown(wanted);

  return (
    <div className={styles.window} data-thud={thud || undefined} aria-hidden="true">
      <div className={styles.sill} />
      {seen.map((f) => (
        <Picture key={f} face={f} inKit={inKit} on={f === shown} first={f === seen[0]} onReady={ready.includes(f) ? undefined : () => setReady((r) => [...r, f])} />
      ))}
      <div className={styles.visor} data-on={(words && shown === 'off') || undefined}>
        <Dots text={words ?? ' '} cols={COLS} rows={ROWS} unlit />
      </div>
    </div>
  );
}

function Picture({ face, inKit, on, first, onReady }: { face: Face; inKit: boolean; on: boolean; first: boolean; onReady: (() => void) | undefined }) {
  const { phone, wide } = pictureOf(face, inKit);
  return (
    <picture className={styles.pic} data-on={on || undefined}>
      <source media="(min-width: 640px)" srcSet={wide.src} width={900} height={380} />
      <img src={phone.src} width={390} height={200} alt="" decoding="async" fetchPriority={first ? 'high' : 'auto'} onLoad={onReady} />
    </picture>
  );
}

/** What is left of a step, as his visor counts it: minutes and seconds, then hours, then days. */
export function visorTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 6000) return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const hours = Math.round(s / 3600);
  return hours < 48 ? `${hours} H` : `${Math.round(hours / 24)} D`;
}
