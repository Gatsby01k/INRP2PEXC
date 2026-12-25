'use client';

import { type CSSProperties, type MouseEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { wideEms } from '../../../../components/figure.ts';
import w from '../../../../components/window/window.module.css';
import b from './bar.module.css';
import { DEAL_END, DEAL_KEY } from './marks.ts';

/**
 * Whether the page's own key is out of the hand's reach: scrolled away, or not on a short phone's first screen yet.
 * From the end of the page's paper on (`DEAL_END`) the bar has done its part, and the app's offer takes its place
 * (`app/useAppReach.ts`).
 */
function useOutOfReach(): boolean {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const seen = new Set<Element>();
    let ended = false;
    const decide = () => setOut(seen.size === 0 && !ended);
    // Most of a key on the screen is a key in reach.
    const keys = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.intersectionRatio >= 0.6) seen.add(e.target);
          else seen.delete(e.target);
        }
        decide();
      },
      { threshold: [0, 0.6] },
    );
    for (const key of document.querySelectorAll(`[${DEAL_KEY}]`)) keys.observe(key);
    // The screen, and everything above it: the end counts as reached however far past it the page was thrown.
    const end = new IntersectionObserver(
      (entries) => {
        ended = entries.at(-1)?.isIntersecting ?? false;
        decide();
      },
      { rootMargin: '1000000px 0px 0px 0px' },
    );
    const last = document.querySelector(`[${DEAL_END}]`);
    if (last) end.observe(last);
    return () => {
      keys.disconnect();
      end.disconnect();
    };
  }, []);
  return out;
}

/**
 * The deal, kept in the hand (DECISIONS D-52): a strip of the same paper at the foot of a phone's screen with what the
 * visitor's amount comes to and the key that asks for it, for as long as the page's own key is out of reach. It is drawn
 * over the page and not in it, because a slip is a container of its own and would hold it; the page works without it.
 */
export function DealBar({
  name,
  line,
  figure,
  label,
  href,
  tone,
  lang,
  onGo,
}: {
  /** What it is, for whoever hears the page. */
  name: string;
  /** What stands beside the key: a figure's label, or a few words where there is no figure. */
  line: string;
  figure?: string | undefined;
  label: string;
  href: string;
  tone?: 'black' | undefined;
  lang?: string | undefined;
  onGo?: ((e: MouseEvent<HTMLAnchorElement>) => void) | undefined;
}) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  const out = useOutOfReach();
  useEffect(() => setBody(document.body), []);
  if (!body) return null;
  return createPortal(
    <div className={`${w.kit} ${b.bar}`} data-shown={out || undefined} inert={!out} role="region" aria-label={name} lang={lang} data-testid="deal-bar">
      <p className={b.line} data-figure={figure ? '' : undefined}>
        <span>{line}</span>
        {figure ? (
          <b className={w.wide} style={{ '--ems': wideEms(figure).toFixed(2) } as CSSProperties}>
            {figure}
          </b>
        ) : null}
      </p>
      <a className={`${w.key} ${b.key}`} data-size="sm" data-tone={tone} href={href} onClick={onGo}>
        {label}
      </a>
    </div>,
    body,
  );
}
