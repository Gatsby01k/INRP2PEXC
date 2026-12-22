import { useId } from 'react';
import { MARK, MARK_INK } from './mark.ts';
import styles from './window.module.css';

/**
 * The round ink stamp a finished slip gets: INRP2P's own mark inside a ring of words, with the day it was struck. Drawn,
 * not a picture, so the date is the deal's; the filter leaves the ink uneven, as a hand does. The slip says the same in
 * words, so this is decoration.
 */
export function Stamp({ word, date, hit = false, className }: { word: string; date: string; hit?: boolean; className?: string | undefined }) {
  const id = useId();
  return (
    <svg className={`${styles.stamp} ${className ?? ''}`} data-hit={hit || undefined} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <defs>
        <path id={`${id}t`} d="M100 100m-74 0a74 74 0 1 1 148 0" />
        <path id={`${id}b`} d="M100 100m-83.5 0a83.5 83.5 0 0 0 167 0" />
        <filter id={`${id}f`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="3" seed="4" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -6 4.35" result="m" />
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -8 5.75" result="gm" />
          <feComposite in="SourceGraphic" in2="m" operator="in" result="a" />
          <feComposite in="a" in2="gm" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#${id}f)`} fill="none" stroke="currentColor">
        <circle cx="100" cy="100" r="95" strokeWidth="5" />
        <circle cx="100" cy="100" r="65" strokeWidth="2.6" />
        <g className={styles.hindi} fill="currentColor" stroke="none" fontWeight="800" fontSize="20.5">
          <text letterSpacing="1.6">
            <textPath href={`#${id}t`} startOffset="50%" textAnchor="middle">
              {`INRP2P  ·  ${word}  ·  `}
              {/* Said to be Hindi, so that while our letters are on their way the browser goes straight to a face of the
                  phone's for it. Unsaid, it asked every font of the system, longer than laying out all the page. */}
              <tspan lang="hi">चुकता</tspan>
            </textPath>
          </text>
          <text letterSpacing="1.4" fontSize="18">
            <textPath href={`#${id}b`} startOffset="50%" textAnchor="middle">
              {date}
            </textPath>
          </text>
        </g>
        <Mark transform="translate(100 101) scale(.345) translate(-256 -250)" heavy />
      </g>
    </svg>
  );
}

/** INRP2P's mark in one ink, on its own 512 grid. `heavy` thickens it for a small or uneven print. */
export function Mark({ transform, heavy = false }: { transform?: string; heavy?: boolean }) {
  const ink = heavy ? MARK_INK.heavy : MARK_INK.plain;
  return (
    <g {...(transform ? { transform } : {})} stroke="currentColor" fill="none">
      <path strokeWidth={ink.ring} d={MARK.ring} />
      <path strokeWidth={ink.spokes} strokeLinecap="round" d={MARK.spokes} />
      <g fill="currentColor" stroke="none">
        {MARK.nodes.map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r={ink.node} />
        ))}
      </g>
      <circle {...MARK.hub} strokeWidth={ink.hub} />
      <path strokeWidth={ink.rupee} strokeLinecap="round" strokeLinejoin="round" transform={MARK.rupeeAt} d={MARK.rupee} />
    </g>
  );
}

/** The mark on its own, in the colour of the words beside it. */
export function MarkSign({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} viewBox="86 80 340 340" aria-hidden="true" focusable="false">
      <Mark />
    </svg>
  );
}
