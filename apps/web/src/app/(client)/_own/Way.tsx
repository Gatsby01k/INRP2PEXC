import type { ReactNode } from 'react';
import { Tick } from '../../../components/window/Slip.tsx';
import t from './papers.module.css';

export interface WayStep {
  readonly title: ReactNode;
  readonly text?: ReactNode;
  /** The one key that does it, on the step you are at. */
  readonly key?: ReactNode;
  /** Whether it is done; without it, the steps before `now` are. */
  readonly state?: 'done' | 'now' | 'next';
}

/**
 * A way with numbered steps, printed as a form's parts are: the ones behind are ticked in ink, the one you are at is on
 * yellow with its key, the ones ahead are only printed.
 */
export function Way({ steps, now }: { steps: readonly WayStep[]; now?: number }) {
  return (
    <ol className={t.way}>
      {steps.map((s, i) => {
        const state = s.state ?? (now === undefined ? 'next' : i < now ? 'done' : i === now ? 'now' : 'next');
        return (
          <li key={i} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
            <span className={t.wayNo} aria-hidden="true">
              {state === 'done' ? <Tick /> : i + 1}
            </span>
            <div>
              <b>
                {s.title}
                {state === 'done' ? <span className="ix-visually-hidden"> (done)</span> : null}
              </b>
              {s.text ? <p>{s.text}</p> : null}
              {s.key}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
