import { LOCKUP, MARK, NAME, NAME_EDGES } from './mark.ts';

/** The mark in one ink, to stand in another drawing: on its own 511 grid, the hub at `MARK_MIDDLE`. */
export function Mark({ transform }: { transform?: string }) {
  return <path fill="currentColor" stroke="none" {...(transform ? { transform } : {})} d={MARK} />;
}

/** The name in another drawing: `mid` of it at `x`, standing on `y`, its type `size` high. */
export function Name({ x, y, size }: { x: number; y: number; size: number }) {
  const scale = size / 1000;
  return <path fill="currentColor" stroke="none" transform={`translate(${x - ((NAME_EDGES[0] + NAME_EDGES[1]) / 2) * scale} ${y}) scale(${scale})`} d={NAME} />;
}

/** The mark on its own, in the colour of the words beside it. As tall as it is wide, so a holder can give it a width alone. */
export function MarkSign() {
  return (
    <svg width={LOCKUP.mark.size} viewBox={LOCKUP.mark.box} aria-hidden="true" focusable="false">
      <Mark />
    </svg>
  );
}

/**
 * The logo: the mark and the name beside it, in one ink and one proportion everywhere. It takes the size of the type it
 * stands in, so whoever holds it says only `font-size` and `color`; the name is said once in words, for a reader.
 */
export function Logo() {
  return (
    <>
      <MarkSign />
      <svg data-logo-name="" width={LOCKUP.name.width} height={LOCKUP.name.height} viewBox={LOCKUP.name.box} aria-hidden="true" focusable="false">
        <path fill="currentColor" d={NAME} />
      </svg>
      <span className="ix-visually-hidden">INRP2P</span>
    </>
  );
}
