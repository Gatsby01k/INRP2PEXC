import type { CSSProperties, ReactNode } from 'react';
import type { PrizeResult, SideRuns } from '@inrp2p/robot';
import { type Prize, claimBy, prizeSteps } from '@inrp2p/robot/prize';
import { dayLabel } from '@inrp2p/robot/super-over';
import { Dots, dotsWide } from '../../components/window/Dots.tsx';
import { SignLights } from '../../components/window/Sign.tsx';
import w from '../../components/window/window.module.css';
import { CapIcon } from '../(client)/_play/CapIcon.tsx';
import { KITS, type KitId } from '../(client)/_play/kits.ts';
import groundWide from './img/ground-wide.webp';
import ground from './img/ground.webp';
import s from './supercricket.module.css';

/**
 * The pieces SuperCricket's pages share: the game's own page on the app's host (ADR 0048) and its public page, with the
 * season's matches under it (ADR 0051). Bhai's window by the ground, the scoreboard, and what is printed on the slips.
 * Plain drawings and lists with no state of their own, so a page rendered on the server and one drawn in the browser use
 * the same ones.
 */

/** How large a page's name is set, by how much of it there is. */
const sizeOf = (length: number): 's' | 'm' | 'l' => (length <= 13 ? 's' : length <= 20 ? 'm' : 'l');

/**
 * What a page of the game opens on: its name and what it is on the wall, and beside them Bhai at his window by the ground
 * — India's kit on, the bat raised, the wicket behind him — with the day in lights over him and the way into the game on
 * the slip under him (`children`). In the hand it is one roll: the window, the name, the key.
 */
export function Stage({ sign, title, soft, lede, fine, children }: {
  readonly sign: string;
  readonly title: string;
  /** The heading's second, quieter line: "with Bhai", or a match's "1st ODI · Delhi". */
  readonly soft: string;
  readonly lede: string;
  readonly fine: string;
  readonly children: ReactNode;
}) {
  return (
    <section className={s.stage} aria-labelledby="game-title">
      <div className={s.head}>
        <h1 id="game-title" className={s.title} data-size={sizeOf(title.length)}>
          {title}
          <span> {soft}</span>
        </h1>
        <p className={s.lede}>{lede}</p>
      </div>
      <div className={s.scene}>
        <span className={s.sill} aria-hidden="true" />
        <picture>
          <source media="(min-width: 640px)" srcSet={groundWide.src} width={760} height={630} />
          <img className={s.picture} src={ground.src} width={390} height={260} alt="Bhai at his window in India’s kit, the bat raised" fetchPriority="high" />
        </picture>
        <p className={s.sign}>
          <SignLights text={sign} />
        </p>
      </div>
      <div className={`${w.slip} ${s.slip}`}>
        {children}
        <p className={s.fine}>{fine}</p>
        <span className={w.zig} aria-hidden="true" />
      </div>
    </section>
  );
}

/** A line of the ground's own board, on the slip: who wears the cap, or what is to be beaten, and the runs in lights. */
export function ScoreLine({ label, name, runs, cap = false, says }: { readonly label: string; readonly name: string; readonly runs: number | null; readonly cap?: boolean; readonly says: string }) {
  return (
    <div className={s.score} role="group" aria-label={says}>
      {cap ? <CapIcon className={s.scoreCap} /> : null}
      <span>
        <small>{label}</small>
        <b>{name}</b>
      </span>
      {runs === null ? null : <Runs runs={runs} />}
    </div>
  );
}

/** Runs in lights. A reader hears the number. */
function Runs({ runs }: { readonly runs: number }) {
  const text = String(runs);
  const cols = dotsWide(text);
  return (
    <span className={s.runs} style={{ '--cols': cols } as CSSProperties}>
      <Dots text={text} cols={cols} rows={7} small />
      <span className="ix-visually-hidden">{text}</span>
    </span>
  );
}

/** The scoreboard at the ground: its name in lights, how many are on it, its rows (`Row`), and what is said under them. */
export function Scoreboard({ id, title, count, testId, foot, children }: { readonly id: string; readonly title: string; readonly count?: ReactNode; readonly testId?: string | undefined; readonly foot?: ReactNode; readonly children: ReactNode }) {
  return (
    <section className={s.board} aria-labelledby={id} data-testid={testId}>
      <header>
        <h2 id={id}>
          <SignLights text={title} />
        </h2>
        {count ? <span>{count}</span> : null}
      </header>
      {children}
      {foot ? <footer>{foot}</footer> : null}
    </section>
  );
}

/** The rows of a scoreboard, in their order; more than fifteen of them stand in two columns where there is room. */
export const Rows = ({ children }: { readonly children: readonly ReactNode[] }) => (
  <ol className={s.rows} data-long={children.length > 15 ? '' : undefined}>
    {children}
  </ol>
);

/** One batter on a board: the place — the cap, for the first; a day, where the row is one — the name, a prize the place carries, and the runs. */
export function Row({ place, name, runs, me = false, cash, paid = false, href, says }: { readonly place: number | string; readonly name: string; readonly runs: number | null; readonly me?: boolean; readonly cash?: string | null | undefined; readonly paid?: boolean; readonly href?: string; readonly says?: string }) {
  const line = (
    <>
      <span className={s.place}>{place === 1 ? <CapIcon /> : place}</span>
      <span className={s.name}>
        <span>{name}</span>
        {me ? <em>You</em> : null}
        {cash ? <i data-paid={paid ? '' : undefined}>{cash}</i> : null}
      </span>
      {runs === null ? null : <Runs runs={runs} />}
    </>
  );
  return (
    <li className={s.row} data-me={me ? '' : undefined} data-day={typeof place === 'string' ? '' : undefined}>
      {href ? (
        <a href={href} aria-label={says}>
          {line}
        </a>
      ) : (
        <div>{line}</div>
      )}
    </li>
  );
}

/** A board with nobody on it yet: its dark lamps, and what is said over them. */
export function Unplayed({ children }: { readonly children: ReactNode }) {
  return (
    <div className={s.unplayed}>
      <Dots text="" cols={150} rows={27} unlit />
      <p>{children}</p>
    </div>
  );
}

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
    <aside className={s.how} aria-label="How it plays">
      <ul>
        {(scams ? [...HOW, SCAM_LAMP] : HOW).map((h) => (
          <li key={h.led}>
            <span className={s.lamp}>
              <Dots text={h.led} cols={17} rows={13} unlit small />
            </span>
            <b>{h.title}</b>
            <span>{h.sub}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** A closed prize day's winners for everybody to see: the places, the runs, the prizes, and which were sent. */
export function Winners({ result }: { readonly result: PrizeResult }) {
  const sent = result.rows.filter((r) => r.paid).length;
  return (
    <Scoreboard id={`winners-${result.day}`} testId="prize-winners" title={`${dayLabel(result.day)} · winners`} count={`${sent} of ${result.rows.length} sent`}>
      <Rows>
        {result.rows.map((r) => (
          <Row key={r.place} place={r.place} name={r.name} runs={r.runs} cash={`${r.usdt} USDT${r.paid ? ' · sent' : ''}`} paid={r.paid} />
        ))}
      </Rows>
    </Scoreboard>
  );
}

/** What hangs under the way into the game: one roll of paper, a perforation between its parts. Nothing to say, no roll. */
export function Roll({ children }: { readonly children: readonly ReactNode[] }) {
  const parts = children.filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <div className={`${w.slip} ${s.roll}`}>
      {parts}
      <span className={w.zig} aria-hidden="true" />
    </div>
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
      <p className={s.partTitle}>{title}</p>
      <div className={s.sides} aria-hidden="true">
        <span>
          {KITS[home].name} <b>{a.toLocaleString('en-IN')}</b>
        </span>
        <span>
          {KITS[away].name} <b>{b.toLocaleString('en-IN')}</b>
        </span>
      </div>
      <div className={s.bar} aria-hidden="true" style={{ '--home': KITS[home].primary, '--away': KITS[away].primary, '--share': `${share}%` } as CSSProperties} />
      <p>{sub}</p>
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
      <summary className={s.partTitle}>
        {dayLabel(prize.day)}: how the {prize.usdt} USDT is paid
      </summary>
      <ul>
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

/** Who wore the cap the day before. */
export function Yesterday({ label, name, runs }: { readonly label: string; readonly name: string; readonly runs: number }) {
  return (
    <p className={s.yesterday}>
      <CapIcon />
      <span>
        {label}: <b>{name}</b> · {runs}
      </span>
    </p>
  );
}
