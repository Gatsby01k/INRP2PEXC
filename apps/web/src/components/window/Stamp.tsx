import { useId } from 'react';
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
              {`INRP2P  ·  ${word}  ·  चुकता`}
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
  const [ring, spoke, node, hub, rupee] = heavy ? [32, 22, 28, 14, 3.1] : [26, 18, 25, 13, 3];
  return (
    <g {...(transform ? { transform } : {})} stroke="currentColor" fill="none">
      <path strokeWidth={ring} d="M108.3 276A150 150 0 0 1 185.6 117.6M326.4 117.6A150 150 0 0 1 403.7 276M339.9 374.4A150 150 0 0 1 172.1 374.4" />
      <path strokeWidth={spoke} strokeLinecap="round" d="M256 180V128M194 286 150 312M318 286 362 312" />
      <g fill="currentColor" stroke="none">
        <circle cx="256" cy="128" r={node} />
        <circle cx="150" cy="312" r={node} />
        <circle cx="362" cy="312" r={node} />
      </g>
      <circle cx="256" cy="250" r="57" strokeWidth={hub} />
      <path strokeWidth={rupee} strokeLinecap="round" strokeLinejoin="round" transform="translate(256 250) scale(4.8) translate(-12.2 -12.3)" d="M8.5 7.5h7M8.5 10.5h7M10 7.5c2.6 0 3.9 1.1 3.9 2.9 0 1.9-1.4 3-3.9 3H9l4.8 3.6" />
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
