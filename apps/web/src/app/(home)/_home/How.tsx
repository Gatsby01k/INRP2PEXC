'use client';

import type { HomeWords } from '../../../content/window/home.ts';
import { useHomeDeal } from './HomeDeal.tsx';
import h from './home.module.css';

/**
 * One deal, as its slip prints it: four lines, with the times of a deal that began a moment ago, told to whoever is
 * reading — somebody who turned the slip over to buy reads a buyer's four (DECISIONS D-52).
 */
export function How({ words, times }: { words: HomeWords['how']; times: readonly { readonly iso: string; readonly text: string }[] }) {
  const { side } = useHomeDeal();
  return (
    <section className={`${h.part} ${h.how}`} id="how-it-works" aria-labelledby="how-title">
      {/* The old address of the home page's reasons, still linked from the guides: the same promise, kept here. */}
      <span id="why" />
      <h2 id="how-title">{words.title[side]}</h2>
      <ol className={h.steps}>
        {words.lines[side].map(([title, body], i) => (
          <li key={title}>
            <time dateTime={times[i]?.iso}>{times[i]?.text}</time>
            <div>
              <b>{title}</b>
              <span>{body}</span>
            </div>
          </li>
        ))}
      </ol>
      <p className={h.quiet}>{words.note}</p>
    </section>
  );
}
