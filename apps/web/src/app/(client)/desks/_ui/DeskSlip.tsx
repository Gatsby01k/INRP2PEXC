import type { ReactNode } from 'react';
import type { DeskPage } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import type { DeskWords } from '../../../../content/window/desks.ts';
import type { LinkWords } from '../../../../content/window/links.ts';
import { say } from '../../../../i18n/lang.ts';
import b from '../../_window/board.module.css';
import { rate } from '../../desk/_ui/format.ts';
import styles from '../desks.module.css';

/** Whose window it is: what the trader says of themself, their number, what they have done here, and their two prices. */
export function DeskSlip({ name, desk, words: x, prices, children }: { name: string; desk: DeskPage | null; words: LinkWords['deal']['desk']; prices?: DeskWords; children?: ReactNode }) {
  const lines: [string, string][] = [];
  if (desk && prices && desk.status === 'LIVE') {
    lines.push([prices.sellAt, desk.prices.SELL_USDT ? rate(desk.prices.SELL_USDT.rate) : prices.off], [prices.buyAt, desk.prices.BUY_USDT ? rate(desk.prices.BUY_USDT.rate) : prices.off]);
  }
  if (desk && desk.record.completedDeals > 0) lines.push([x.done, String(desk.record.completedDeals)]);
  if (desk?.record.medianMinutes) lines.push([x.time, say(x.minutes, { n: desk.record.medianMinutes })]);
  return (
    <section className={b.slip} data-tilt="right" aria-label={name}>
      <div className={w.head}>
        <h2 className={b.slipTitle}>{name}</h2>
        {desk?.deskNo ? <span className={w.serial}>{say(x.no, { no: desk.deskNo })}</span> : null}
      </div>
      <p className={styles.about}>{desk?.about || x.line}</p>
      {lines.length > 0 ? (
        <dl className={w.fields}>
          {lines.map(([k, v]) => (
            <div key={k} className={w.field}>
              <dt>{k}</dt>
              <dd className={w.num}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children}
    </section>
  );
}
