import type { ReactNode } from 'react';
import type { DeskDeal } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import b from '../../_window/board.module.css';
import { inr, rate, usdt } from './format.ts';

const none = (v: string | null) => !v || !/[1-9]/.test(v);

/**
 * What a desk agreed with its client, beside the deal's slip: the client's side at the desk's price, the desk's own USDT,
 * and what INRP2P and the network take out of it. On the slip are only the figures the desk itself moves.
 */
export function DeskTerms({ deal }: { deal: DeskDeal }) {
  const sells = deal.direction === 'SELL_USDT';
  return (
    <section className={b.slip} data-tilt="left" data-keep="" aria-labelledby="terms-title">
      <h2 id="terms-title" className={b.slipTitle}>
        {deal.clientName}
      </h2>
      <p className={b.about}>
        {sells ? 'sells you USDT' : 'buys USDT from you'}
        {deal.via === 'LINK' ? ', by your link' : ''}
      </p>
      <dl className={w.fields}>
        <Row label={sells ? 'They sell' : 'They buy'}>{usdt(deal.usdt)}</Row>
        <Row label="Your price">{rate(deal.rate).replace(' / USDT', '')}</Row>
        <Row label={sells ? 'You pay' : 'You receive'}>{inr(deal.inr)}</Row>
        <Row label={sells ? 'You receive' : 'You lock'}>{usdt(deal.deskUsdt)}</Row>
        <Row label="INRP2P’s fee">{usdt(deal.fee)}</Row>
        {none(deal.network) ? null : <Row label="TRON’s fee">{usdt(deal.network!)}</Row>}
        <Row label="Taken">
          {dayMonth(deal.at)}, {clock(deal.at)}
        </Row>
      </dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={w.field}>
      <dt>{label}</dt>
      <dd className={w.num}>{children}</dd>
    </div>
  );
}
