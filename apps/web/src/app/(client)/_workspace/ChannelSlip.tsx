import type { ReactNode } from 'react';
import ws from './workspace.module.css';
import t from './telegram.module.css';

/** One place Bhai's word reaches a person at, on a slip of its own: its name, whether it is on, what it does, its key. */
export function ChannelSlip({ id, titleId, title, on = null, about, children }: { id?: string; titleId: string; title: string; on?: string | null; about: string; children?: ReactNode }) {
  return (
    <section className={t.card} aria-labelledby={titleId} id={id}>
      <h2 id={titleId} className={t.title}>
        {title}
        {on ? (
          <span className={ws.pill} data-tone="live">
            {on}
          </span>
        ) : null}
      </h2>
      <p className={t.about}>{about}</p>
      {children}
    </section>
  );
}
