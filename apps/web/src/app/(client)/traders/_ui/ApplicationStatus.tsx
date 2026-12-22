import Link from 'next/link';
import type { DestinationView, ReviewState, TraderHome } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import pieces from '../../_workspace/workspace.module.css';
import { inr, usdt } from './format.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

const EXPERIENCE: Record<string, string> = { BINANCE: 'Binance P2P', BYBIT: 'Bybit P2P', OTHER: 'Another P2P platform', NONE: 'No P2P experience' };
const WORDS: Record<ReviewState, string> = { PENDING_REVIEW: 'Pending review', VERIFIED: 'Verified', REJECTED: 'Rejected', ARCHIVED: 'Archived' };
const TONE: Record<ReviewState, string> = { PENDING_REVIEW: 'progress', VERIFIED: 'done', REJECTED: 'hold', ARCHIVED: 'idle' };

/** Where the desk's review of a bank account or a wallet stands. Only a verified one is ever settled through. */
function Detail({ title, d }: { title: string; d: DestinationView }) {
  return (
    <div className={t.detail}>
      <span>{title}</span>
      <b>{d.label}</b>
      <span className={pieces.pill} data-tone={TONE[d.state]}>
        {WORDS[d.state]}
      </span>
      {d.note ? <p>INRP2P’s note: {d.note}</p> : null}
    </div>
  );
}

/**
 * Under review, or not approved: what was applied for, where the review of the bank account and the wallet stands, and —
 * when there is one — the way forward. A detail INRP2P rejected can be replaced without starting over.
 */
export function ApplicationStatus({ home }: { home: TraderHome }) {
  const a = home.application!;
  const rejected = home.state === 'REJECTED';
  const provides = a.offersBuy && a.offersSell ? 'INR and USDT' : a.offersBuy ? 'INR' : 'USDT';
  const detailRejected = a.bank.state === 'REJECTED' || a.wallet.state === 'REJECTED';
  const contact = [a.telegram, a.phoneLast4 ? `phone ••••${a.phoneLast4}` : null].filter(Boolean).join(' · ');
  const amounts = (typical: string, daily: string | null, say: (v: string) => string) => (daily ? `${say(typical)} an order, ${say(daily)} a day` : say(typical));
  return (
    <section className={shell.card} aria-labelledby="application-title">
      <div className={shell.cardHead}>
        <h2 id="application-title" className={shell.cardTitle}>
          Your application
        </h2>
        <span className={pieces.pill} data-tone={rejected ? 'hold' : 'progress'}>
          {rejected ? 'Not approved' : 'Under review'}
        </span>
      </div>
      {/* What to do next — the reserve, then prices — is the way beside it; this paper is what was applied for. */}
      <div>
        <Detail title="Bank account" d={a.bank} />
        <Detail title="TRC20 wallet" d={a.wallet} />
      </div>
      {!rejected && detailRejected && home.canApply ? (
        <Link className={w.key} data-tone="paper" data-size="md" href="/traders/settlement">
          Submit new details
        </Link>
      ) : null}
      <dl className={w.fields}>
        <div className={w.field}>
          <dt>Name</dt>
          <dd>
            {a.fullName}, {a.entityType === 'COMPANY' ? 'company' : 'individual'}
          </dd>
        </div>
        {contact ? (
          <div className={w.field}>
            <dt>Contact</dt>
            <dd>{contact}</dd>
          </div>
        ) : null}
        {a.experience ? (
          <div className={w.field}>
            <dt>P2P experience</dt>
            <dd>{EXPERIENCE[a.experience]}</dd>
          </div>
        ) : null}
        <div className={w.field}>
          <dt>You provide</dt>
          <dd>{provides}</dd>
        </div>
        {a.typicalInr ? (
          <div className={w.field}>
            <dt>INR</dt>
            <dd>{amounts(a.typicalInr, a.dailyInr, inr)}</dd>
          </div>
        ) : null}
        {a.typicalUsdt ? (
          <div className={w.field}>
            <dt>USDT</dt>
            <dd>{amounts(a.typicalUsdt, a.dailyUsdt, usdt)}</dd>
          </div>
        ) : null}
        <div className={w.field}>
          <dt>Applied</dt>
          <dd>
            {dayMonth(a.appliedAt)}, {clock(a.appliedAt)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
