import Link from 'next/link';
import type { TraderHome, TraderNetworkView } from '@inrp2p/traders';
import { BankMark, UsdtOnTron } from '../../../../components/PayMarks.tsx';
import { Tick } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import { inr, isZero, trx, usdt } from './format.ts';
import { StopChange } from './StopChange.tsx';
import { levelAsk } from './levels.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/** The papers beside a working trader's orders: the money it deals with, the size of a deal it may take, where it is paid. */

/** How much of a figure is taken, ruled in ink. */
export function InkBar({ part, whole }: { part: number; whole: number }) {
  return (
    <span className={t.bar} aria-hidden="true">
      <span style={{ width: `${whole > 0 ? Math.min(100, (part / whole) * 100).toFixed(1) : 0}%` }} />
    </span>
  );
}

function Pile({ label, figure, held, free }: { label: string; figure: string | null; held: string | null; free: string | null }) {
  const a = free ? Number(free) : 0;
  const h = held ? Number(held) : 0;
  return (
    <div className={t.pile}>
      <span>{label}</span>
      <b className={t.figure}>{figure ?? 'Not offered'}</b>
      {figure !== null ? (
        <>
          <InkBar part={a} whole={a + h} />
          <small>{h > 0 ? `${label.startsWith('Rupees') ? inr(held!) : usdt(held!)} held for open orders` : 'Nothing held'}</small>
        </>
      ) : null}
    </div>
  );
}

/** What the trader can deal with now: rupees to buy with and USDT to sell, each with what open orders hold. */
export function Money({ home }: { home: TraderHome }) {
  const buy = home.blocks.find((b) => b.side === 'BUY_USDT');
  const sell = home.blocks.find((b) => b.side === 'SELL_USDT');
  return (
    <section className={`${shell.card} ${t.money}`} aria-label="Your money for orders">
      <Pile label="Rupees to buy with" figure={buy ? inr(buy.available) : null} held={buy?.held ?? null} free={buy?.available ?? null} />
      <Pile label="USDT to sell" figure={sell ? usdt(sell.available) : null} held={sell?.held ?? null} free={sell?.available ?? null} />
      {home.earnings && home.earnings.completedOrders > 0 ? (
        <div className={t.pile}>
          <span>Done so far</span>
          <b className={t.figure}>{usdt(home.earnings.completedUsdt)}</b>
          <small>
            {home.earnings.completedOrders} {home.earnings.completedOrders === 1 ? 'order' : 'orders'}, {inr(home.earnings.completedInr)}
          </small>
        </div>
      ) : null}
    </section>
  );
}

/**
 * A replacement bank account or wallet someone on the account submitted (TD-24, ADR 0024), on yellow: what it is, when it
 * takes effect, and — because the person who did not make it must be able to stop it at once — the key that does.
 */
export function ChangeSlip({ home }: { home: TraderHome }) {
  const { bank, wallet, effectiveAt, waitingOn } = home.proposal;
  if (!bank && !wallet) return null;
  const pending = waitingOn !== null;
  const note = bank?.note ?? wallet?.note ?? null;
  return (
    <section className={t.slip} data-tone="urgent" aria-labelledby="change-title">
      <h2 id="change-title" className={t.when}>
        {pending ? 'Where you are paid is about to change' : 'Your new details were not accepted'}
      </h2>
      <dl className={w.fields}>
        {bank ? (
          <div className={w.field}>
            <dt>New bank account</dt>
            <dd>{bank.label}</dd>
          </div>
        ) : null}
        {wallet ? (
          <div className={w.field}>
            <dt>New TRC20 wallet</dt>
            <dd>{wallet.label}</dd>
          </div>
        ) : null}
      </dl>
      <p className={t.small}>
        {waitingOn === 'HOLD' && effectiveAt
          ? `It takes effect ${dayMonth(effectiveAt)}, ${clock(effectiveAt)}. Everyone on your account was told. If this was not you, stop it now.`
          : waitingOn === 'ORDERS'
            ? 'It takes effect as soon as your orders in progress finish. They settle with the details they were accepted under.'
            : pending
              ? 'INRP2P is checking the new details before they take effect.'
              : `${note ? `INRP2P’s note: ${note}. ` : ''}Your current details keep working.`}
      </p>
      {home.canApply ? (
        <div className={t.keys}>
          {pending ? (
            <StopChange />
          ) : (
            <Link className={w.key} data-tone="black" data-size="md" href="/traders/settlement">
              Submit other details
            </Link>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** What stands behind the trader's deals: its Security Reserve, or — with none held or asked for — its level's own limit. */
export function Limit({ home }: { home: TraderHome }) {
  const r = home.reserve!;
  const l = home.limits;
  // ADR 0040: a trader that holds no reserve and is asked for none deals on its level's own limit — that is the figure.
  if (l && Number(r.balance) === 0 && (r.required === null || isZero(r.required))) {
    return (
      <section className={shell.card} aria-labelledby="reserve-title">
        <div className={shell.cardHead}>
          <h2 id="reserve-title" className={shell.cardTitle}>
            One deal up to
          </h2>
          <Link className={shell.textAction} href="/traders/reserve">
            Raise it
          </Link>
        </div>
        <div className={t.pile}>
          <b className={t.figure}>{usdt(l.maxDeal)}</b>
          <InkBar part={Number(l.open)} whole={Number(l.maxOpen)} />
          <small>
            {l.heldBack
              ? 'Paused after a deal that did not go through. A reserve lets you deal now.'
              : l.next && (l.next.deals > 0 || l.next.days > 0)
                ? `No deposit. More after ${levelAsk(l.next.deals, l.next.days)}, or with a reserve.`
                : 'No deposit. A reserve raises it at once.'}
          </small>
        </div>
      </section>
    );
  }
  return (
    <section className={shell.card} aria-labelledby="reserve-title">
      <div className={shell.cardHead}>
        <h2 id="reserve-title" className={shell.cardTitle}>
          Security reserve
        </h2>
        <Link className={shell.textAction} href="/traders/reserve">
          Manage
        </Link>
      </div>
      <div className={t.pile}>
        <b className={t.figure}>{usdt(r.balance)}</b>
        <InkBar part={Number(r.locked)} whole={Number(r.balance)} />
        <small>
          {usdt(r.locked)} locked for open deals.{l ? ` One deal up to ${usdt(l.maxDeal)}.` : ''}
        </small>
      </div>
    </section>
  );
}

/** Where the trader's money comes in: its registered account and wallet, ticked once they are verified. */
export function PaidAt({ home, network }: { home: TraderHome; network: TraderNetworkView | null }) {
  const reg = home.registered!;
  const verified = !home.issues.includes('DESTINATIONS_INACTIVE');
  const bank = /^(.*?)\s*(•+\s*\d{3,4})$/.exec(reg.bank);
  const mark = verified ? (
    <span role="img" aria-label="Verified">
      <Tick />
    </span>
  ) : null;
  return (
    <section className={shell.card} aria-labelledby="settle-title">
      <div className={shell.cardHead}>
        <h2 id="settle-title" className={shell.cardTitle}>
          You are paid at
        </h2>
        <Link className={shell.textAction} href="/traders/settlement">
          Manage
        </Link>
      </div>
      <ul className={t.paid}>
        <li>
          <BankMark ifsc="" name={bank ? bank[1]! : reg.bank} size={38} />
          <span title={reg.bank}>
            <b>{bank ? bank[1] : reg.bank}</b>
            {bank ? <small className={w.num}>{bank[2]!.replace(/(•+)\s*/, '$1 ')}</small> : null}
          </span>
          {mark}
        </li>
        <li>
          <UsdtOnTron size={38} />
          <span title={reg.walletAddress}>
            <b>Your wallet</b>
            <small className={w.num}>{reg.wallet}</small>
          </span>
          {mark}
        </li>
      </ul>
      {network ? (
        <p className={t.foot}>
          {network.mode === 'GASFREE' ? 'Network fees' : 'Network deposit'}
          <Link href="/traders/network">{network.mode === 'GASFREE' ? 'in each deal, in USDT' : trx(network.available)}</Link>
        </p>
      ) : null}
    </section>
  );
}
