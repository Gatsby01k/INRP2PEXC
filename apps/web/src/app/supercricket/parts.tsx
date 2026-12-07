import type { CSSProperties } from 'react';
import type { PrizeResult, SideRuns } from '@inrp2p/robot';
import { type Prize, claimBy, prizeSteps } from '@inrp2p/robot/prize';
import { dayLabel } from '@inrp2p/robot/super-over';
import { LedSign } from '../(public)/_landing/led/LedSign.tsx';
import { CapIcon } from '../(client)/_play/CapIcon.tsx';
import { KITS, type KitId } from '../(client)/_play/kits.ts';
import s from './supercricket.module.css';

/**
 * The pieces SuperCricket's two pages share: the game's own page on the app's host (ADR 0048) and its public page, with
 * the season's matches under it (ADR 0051). Plain drawings and lists with no state of their own, so a page rendered on
 * the server and one drawn in the browser use the same ones.
 */

/**
 * How the game plays, in lamps: what a tap is worth, what an over asks, what a run of boundaries does — and, on a day
 * whose balls have scams (ADR 0049), what a red ball asks (`SCAM_LAMP`).
 */
const HOW = [
  { led: '6', title: 'Tap as the ball meets the bat', sub: 'Dead on time, a six is worth 9.' },
  { led: '3', title: 'Three wickets', sub: 'Every over asks for more runs.' },
  { led: '×5', title: 'Boundaries in a row', sub: 'Every run counts up to five times.' },
] as const;
const SCAM_LAMP = { led: '4', title: 'Leave the red ball', sub: 'A scam left alone is a four. Touch it and you’re out.' } as const;

/** How it plays, as a list of lamps; with the red ball's on a day whose balls have scams. */
export function HowLamps({ scams }: { readonly scams: boolean }) {
  return (
    <ul className={s.how}>
      {(scams ? [...HOW, SCAM_LAMP] : HOW).map((h) => (
        <li key={h.led} className={s.howItem}>
          <span className={s.howLamp}>
            <LedSign id={`led-how-${h.led === '×5' ? 'x5' : h.led}`} text={h.led} className={s.howLed} />
          </span>
          <span className={s.howWords}>
            <span className={s.howTitle}>{h.title}</span>
            <span className={s.howSub}>{h.sub}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A closed prize day's winners for everybody to see: the places, the runs, the prizes, and which were sent. */
export function Winners({ result }: { readonly result: PrizeResult }) {
  const sent = result.rows.filter((r) => r.paid).length;
  return (
    <section className={s.board} aria-labelledby={`winners-${result.day}`} data-testid="prize-winners">
      <header className={s.boardHead}>
        <h2 id={`winners-${result.day}`} className={s.boardTitle}>
          {dayLabel(result.day)} · winners
        </h2>
        <span className={s.count}>
          {sent} of {result.rows.length} sent
        </span>
      </header>
      <ol className={s.rows}>
        {result.rows.map((r) => (
          <li key={r.place} className={s.row} data-top={r.place === 1 ? '' : undefined}>
            <span className={s.rowLink}>
              <span className={s.place}>{r.place === 1 ? <CapIcon className={s.rowCap} /> : r.place}</span>
              <span className={s.name}>
                <span className={s.nameText}>{r.name}</span>
                <span className={s.cash} data-paid={r.paid ? '' : undefined}>
                  {r.usdt} USDT{r.paid ? ' · sent' : ''}
                </span>
              </span>
              <span className={s.runs}>{r.runs}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** India and the side it plays: the runs their fans made today — or on a day the title names — one bar between them (ADR 0050). */
export function Fans({ sides, home, away, title = 'Fans’ runs today', sub = 'Every innings adds its runs to the side you bat for.' }: { readonly sides: readonly SideRuns[]; readonly home: KitId; readonly away: KitId; readonly title?: string | undefined; readonly sub?: string | undefined }) {
  const runs = (id: KitId): number => sides.find((x) => x.side === id)?.runs ?? 0;
  const a = runs(home);
  const b = runs(away);
  const share = a + b > 0 ? Math.round((a / (a + b)) * 100) : 50;
  return (
    <section className={s.fans} aria-label={`${title}: ${KITS[home].name} ${a}, ${KITS[away].name} ${b}`} data-testid="fans">
      <p className={s.fansTitle}>{title}</p>
      <div className={s.fansNames} aria-hidden="true">
        <span>
          {KITS[home].name} <b>{a.toLocaleString('en-IN')}</b>
        </span>
        <span>
          <b>{b.toLocaleString('en-IN')}</b> {KITS[away].name}
        </span>
      </div>
      <div className={s.fansBar} aria-hidden="true" style={{ '--home': KITS[home].primary, '--away': KITS[away].primary, '--share': `${share}%` } as CSSProperties} />
      <p className={s.fansSub}>{sub}</p>
    </section>
  );
}

/** How a prize day pays, in a few plain lines: shown on the day and in the week before it. */
export function PrizeRules({ prize }: { readonly prize: Prize }) {
  const steps = prizeSteps(prize)
    .map((x) => (x.from === x.to ? `#${x.from} ${x.usdt}` : `#${x.from}–${x.to} ${x.usdt} each`))
    .join(' · ');
  return (
    <details className={s.rules} id="prize-rules">
      <summary className={s.rulesTitle}>
        {dayLabel(prize.day)}: how the {prize.usdt} USDT is paid
      </summary>
      <ul className={s.rulesList}>
        <li>Free to play. Your best innings of {dayLabel(prize.day)}, India time, is the one that counts.</li>
        <li>Sign in and put your name on the table.</li>
        <li>
          The top {prize.places} share {prize.usdt} USDT: {steps}.
        </li>
        <li>One account a person. Innings no hand could play don’t count, and we check the top {prize.places} before paying.</li>
        <li>Ask for your prize by {dayLabel(claimBy(prize.day))}. It goes in USDT (TRC20) to your wallet within three days.</li>
      </ul>
    </details>
  );
}

/** The ground the stage stands for: the outfield's shade and the boundary rope along the foot. Drawn once; nothing moves. */
export function Ground() {
  return (
    <svg className={s.ground} viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M-40 260V128C150 58 360 34 560 40c180 6 330 40 480 96v124Z" className={s.field} />
      <path d="M-40 128C150 58 360 34 560 40c180 6 330 40 480 96" className={s.rope} />
    </svg>
  );
}

/** Three stumps and their bails, in the game's colours, behind Bhai at the crease. */
export function Stumps({ className }: { readonly className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 60 150" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="stump" x1="0" x2="1">
          <stop offset="0" stopColor="#5d86ff" />
          <stop offset="0.45" stopColor="#3461e8" />
          <stop offset="1" stopColor="#1d3fae" />
        </linearGradient>
      </defs>
      <rect x="4" y="12" width="10" height="138" rx="4" fill="url(#stump)" />
      <rect x="25" y="12" width="10" height="138" rx="4" fill="url(#stump)" />
      <rect x="46" y="12" width="10" height="138" rx="4" fill="url(#stump)" />
      <rect x="2" y="5" width="27" height="7" rx="3.5" fill="#ff6a3d" />
      <rect x="31" y="5" width="27" height="7" rx="3.5" fill="#ff6a3d" />
    </svg>
  );
}
