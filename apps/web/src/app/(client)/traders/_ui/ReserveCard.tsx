import Link from 'next/link';
import type { ReserveView } from '@inrp2p/traders';
import { InkBar } from './Papers.tsx';
import { usdt } from './format.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/** The Security Reserve in brief, while the application is still being read: what is held, and how much of what is asked. */
export function ReserveCard({ reserve: r }: { reserve: ReserveView }) {
  return (
    <section className={shell.card} aria-labelledby="reserve-title">
      <div className={shell.cardHead}>
        <h2 id="reserve-title" className={shell.cardTitle}>
          Security Reserve
        </h2>
        <Link className={shell.textAction} href="/traders/reserve">
          Manage
        </Link>
      </div>
      <div className={t.pile}>
        <b className={t.figure}>{usdt(r.balance)}</b>
        {r.required && Number(r.required) > 0 ? <InkBar part={Number(r.balance)} whole={Number(r.required)} /> : null}
        <small>{r.required && Number(r.required) > 0 ? `held, of ${usdt(r.required)} asked for. ` : 'held. '}It is yours: released when you stop and your orders are finished.</small>
      </div>
    </section>
  );
}
