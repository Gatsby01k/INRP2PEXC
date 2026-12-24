import { useId } from 'react';
import { Mark, Name } from '../window/Logo.tsx';
import { MARK_MIDDLE } from '../window/mark.ts';
import d from './door.module.css';
import { RIB, SHADE } from './ribs.ts';

/**
 * The two window pictures: a phone's and a computer's. `hole` is the opening as each picture shows it, `sides` its left
 * and right; the shutter stands on `foot`, its bottom bar under that. A word is painted low, where a shutter half down still
 * shows it, or in the `middle` of one that stays closed. Of INRP2P's own logo `mark` is where its hub is and how wide its ring.
 */
const PHONE = { box: '0 0 390 200', hole: 'M71.4 169.4 70.4 54A57.8 57.8 0 0 1 110.8-1.2H279.2A57.8 57.8 0 0 1 319.6 54L318.6 169.4Z', sides: [71, 319], rib: 10.9, foot: 165, bar: 14, grip: [48, 11], word: [142, 34], middle: 113, mark: [70, 74] } as const;
const WIDE = { box: '0 0 900 380', hole: 'M196.6 293 193.8 47A106.6 106.6 0 0 1 204.6-1.6H695.4A106.6 106.6 0 0 1 706.2 47L703.4 293Z', sides: [194, 706], rib: 22.5, foot: 280, bar: 28, grip: [100, 22], word: [249, 62], middle: 184, mark: [118, 127] } as const;

/** How wide a painted letter is, as a share of its height: enough to know when a word needs a smaller brush. */
const LETTER = 0.72;
/** The mark's ring from side to side, on the mark's own grid. */
const RING = 314.5;

/**
 * The window's rolling shutter, painted as India's shutters are: INRP2P's own with its name and its mark, any other
 * with what `paint` says. How far it is down is the `--down` of whoever stands it there (`Shopfront.tsx`): 0 rolled up,
 * 1 on the counter; a change of it rolls the shutter. It is drawn over the picture and cut to the window's opening, one
 * drawing for a phone's window and one for a computer's.
 */
export function Shutter({ paint, ink, logo, middle = false }: { paint: string; ink: string; logo: boolean; middle?: boolean }) {
  return (
    <>
      <Roll of={PHONE} paint={paint} ink={ink} logo={logo} middle={middle} className={d.phone} />
      <Roll of={WIDE} paint={paint} ink={ink} logo={logo} middle={middle} className={d.wide} />
    </>
  );
}

function Roll({ of: s, paint, ink, logo, middle, className }: { of: typeof PHONE | typeof WIDE; paint: string; ink: string; logo: boolean; middle: boolean; className: string | undefined }) {
  const id = useId();
  const [left, right] = s.sides;
  const wide = right - left;
  const mid = (left + right) / 2;
  const [gripWide, gripHigh] = s.grip;
  const gripTop = s.foot + (s.bar - gripHigh) / 2;
  const [baseline, high] = s.word;
  const brush = Math.min(high, (wide * 0.86) / (paint.length * LETTER));
  return (
    <svg className={`${d.shutter} ${className ?? ''}`} viewBox={s.box} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}h`}>
          <path d={s.hole} />
        </clipPath>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1="0" y1={s.foot - s.rib} x2="0" y2={s.foot} spreadMethod="repeat">
          {RIB.map((dark, i) => (
            <stop key={i} offset={i / (RIB.length - 1)} stopColor="#1c0f04" stopOpacity={dark * 1.25} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6e9d6" />
          <stop offset=".12" stopColor="#ddccb3" />
          <stop offset=".82" stopColor="#cfbb9f" />
          <stop offset="1" stopColor="#8c7a62" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a1700" stopOpacity=".34" />
          <stop offset="1" stopColor="#3a1700" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="1" y2="0">
          {SHADE.map(([at, dark]) => (
            <stop key={at} offset={at} stopColor="#3a1700" stopOpacity={dark} />
          ))}
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}h)`}>
        <g className={d.roll}>
          {/* Down past the bar's top edge, so nothing behind shows between the two while it moves. */}
          <rect x={left} y={-s.foot} width={wide} height={s.foot * 2 + s.bar / 2} fill="#efe6d6" />
          <g color={ink} opacity=".93">
            {logo ? (
              <>
                <Mark transform={`translate(${mid} ${s.mark[0]}) scale(${s.mark[1] / RING}) translate(${-MARK_MIDDLE[0]} ${-MARK_MIDDLE[1]})`} />
                <Name x={mid} y={baseline} size={high} />
              </>
            ) : (
              <text className={d.paint} x={mid} y={(middle ? s.middle : baseline) - (high - brush) * 0.36} fontSize={brush} textAnchor="middle" fill="currentColor">
                {paint}
              </text>
            )}
          </g>
          <rect x={left} y={-s.foot} width={wide} height={s.foot * 2} fill={`url(#${id}r)`} />
          <rect x={left} y={s.foot} width={wide} height={s.bar} fill={`url(#${id}b)`} />
          <rect x={left} y={-s.foot} width={wide} height={s.foot * 2 + s.bar} fill={`url(#${id}e)`} />
          <rect x={mid - gripWide / 2} y={gripTop} width={gripWide} height={gripHigh} rx={gripHigh / 2} fill="#17120e" />
          <rect x={mid - gripWide / 2 + gripHigh * 0.3} y={gripTop + gripHigh * 0.16} width={gripWide - gripHigh * 0.6} height={gripHigh * 0.14} rx={gripHigh * 0.07} fill="#fff" opacity=".32" />
          <rect x={left} y={s.foot + s.bar} width={wide} height={s.rib * 1.5} fill={`url(#${id}s)`} />
        </g>
      </g>
    </svg>
  );
}
