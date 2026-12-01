import Link from 'next/link';
import type { ReactNode } from 'react';
import type { DeskStrip, DeskSwitchboard, QueueGroupKey, SystemHealth } from '@inrp2p/desk';
import { MarkArt } from '../../components/MarkArt.tsx';
import { isPositive, usdtSummary } from './_desk/format.ts';
import { Glyph, type GlyphName } from './_desk/glyphs.tsx';
import { Icon } from './_desk/icons.tsx';
import { LinkPending } from './_desk/LinkPending.tsx';
import q from './queue.module.css';

/**
 * The five places a piece of work can stand, in the order an operator cares: theirs to move, stuck, then whoever
 * else's move it is. Each is a lane of the queue below and the way to see only that lane.
 */
export const LANES: readonly { key: QueueGroupKey; name: string; icon: GlyphName; meaning: string; tone?: 'action' | 'alert' }[] = [
  { key: 'needs_action', name: 'Your move', icon: 'bolt', meaning: 'waiting for you to price or decide', tone: 'action' },
  { key: 'exception', name: 'Stuck', icon: 'problems', meaning: 'on hold until a person rules', tone: 'alert' },
  { key: 'waiting_client', name: 'Client’s move', icon: 'clock', meaning: 'priced, the client decides or pays' },
  { key: 'processing', name: 'In motion', icon: 'pulse', meaning: 'money is moving between the two' },
  { key: 'settlement', name: 'Paying out', icon: 'send', meaning: 'the last payment is going out' },
];

export type TodayCounts = Record<QueueGroupKey, number>;

interface Vital {
  readonly key: string;
  readonly icon: GlyphName;
  readonly label: string;
  readonly value: ReactNode;
  readonly sub: ReactNode;
  readonly href: string;
  readonly tone?: 'success' | 'danger' | 'warning';
}

/**
 * The top of Today. On the left the one figure that says how much is the operator's to move — on the mark's orange,
 * the page's one brand moment, and a single tap to the oldest of it. Beside it how the exchange is doing right now
 * (deals in flight, what the day earned, traders ready, whether anything is in alarm), each a way into its own page;
 * and under those the queue's five lanes. Every P2P deal is priced by its trader (ADR 0019), so there is no rate of
 * the desk's own here. Compact forms are used because it is a summary; every screen where the exact figure is the
 * evidence shows it in full (DECISIONS D-11).
 */
export function Today({
  strip,
  counts,
  view,
  hrefOf,
  first,
  health,
  compact = false,
}: {
  strip: DeskStrip;
  counts: TodayCounts;
  view: QueueGroupKey | 'all';
  /** The link that shows one lane, keeping whatever else the page was showing. */
  hrefOf: (view: QueueGroupKey | 'all') => string;
  /** The oldest piece of work that is the operator's own, when there is one. */
  first: { href: string; who: string } | null;
  /** Absent without `economics:view`: capacity and alarm counts are economics. */
  health: SystemHealth | null;
  /** A row is open beside the queue: the lanes stay, the rest makes room for the work. */
  compact?: boolean;
}) {
  const total = counts.needs_action + counts.exception;
  const find = (id: string) => health?.checks.find((c) => c.id === id);
  const alarms = health?.checks.filter((c) => c.state === 'alarm') ?? [];
  const warns = health?.checks.filter((c) => c.state === 'warn') ?? [];
  const sell = find('traders_ready_sell_usdt');
  const buy = find('traders_ready_buy_usdt');

  const vitals: Vital[] = [
    {
      key: 'open',
      icon: 'deals',
      label: 'Open deals',
      value: String(strip.openTrades),
      sub: strip.tradesOnHold > 0 ? <span className={q.vitalBad}>{strip.tradesOnHold} stuck</span> : 'none stuck',
      href: '/orders',
    },
    ...(strip.realizedMarginTodayUsdt !== undefined
      ? [
          {
            key: 'earned',
            icon: 'earnings' as const,
            label: 'Earned today',
            value: <span title="INRP2P’s margin and fees realized in the ledger today (IST)">{usdtSummary(strip.realizedMarginTodayUsdt)}</span>,
            sub: 'in the ledger',
            href: '/pnl',
            ...(isPositive(strip.realizedMarginTodayUsdt, 'USDT') ? { tone: 'success' as const } : {}),
          },
        ]
      : []),
    ...(sell && buy
      ? [
          {
            key: 'traders',
            icon: 'traders' as const,
            label: 'Traders ready',
            value: (
              <>
                {sell.value}
                <span className={q.vitalSlash}> · </span>
                {buy.value}
              </>
            ),
            sub: 'for sellers · for buyers',
            href: '/trader-desk',
            ...(sell.value === 0 || buy.value === 0 ? { tone: 'warning' as const } : {}),
          },
        ]
      : []),
    ...(health
      ? [
          {
            key: 'system',
            icon: 'system' as const,
            label: 'System',
            value: alarms.length > 0 ? `${alarms.length} alarm${alarms.length === 1 ? '' : 's'}` : warns.length > 0 ? `${warns.length} to check` : 'All good',
            sub: alarms.length > 0 ? alarms[0]!.title : warns.length > 0 ? warns[0]!.title : 'every signal fine',
            href: '/system',
            tone: alarms.length > 0 ? ('danger' as const) : warns.length > 0 ? ('warning' as const) : ('success' as const),
          },
        ]
      : []),
  ];

  return (
    <div className={q.today} aria-label="Operational status" {...(compact ? { 'data-compact': '' } : {})}>
      <Link href={first?.href ?? hrefOf('all')} className={q.focus} scroll={false} {...(total === 0 ? { 'data-calm': '' } : {})} data-testid="desk-focus">
        <MarkArt className={q.focusArt} stages={total === 0 ? 3 : counts.exception > 0 ? 1 : 2} hub={false} live={total > 0} />
        <span className={q.focusLabel}>{total > 0 ? 'Needs you now' : 'All clear'}</span>
        <span className={q.focusFigure}>
          <span className={q.focusCount}>{total}</span>
          <span className={q.focusWords}>{total === 1 ? 'thing to move' : total > 0 ? 'things to move' : 'nothing is waiting for you'}</span>
        </span>
        {first ? (
          <span className={q.focusGo}>
            Start with {first.who}
            <Icon name="arrowRight" size={14} />
          </span>
        ) : (
          <span className={q.focusNote}>{total > 0 ? 'Open the queue below' : 'New work shows up here by itself'}</span>
        )}
      </Link>

      <div className={q.board}>
        {vitals.length > 0 ? (
          <div className={q.vitals} aria-label="The exchange right now">
            {vitals.map((v) => (
              <Link key={v.key} href={v.href} className={q.vital} {...(v.tone ? { 'data-tone': v.tone } : {})}>
                <span className={q.vitalTile} aria-hidden="true">
                  <Glyph name={v.icon} size={22} />
                </span>
                <div className={q.vitalText}>
                  <span className={q.vitalLabel}>{v.label}</span>
                  <span className={q.vitalValue}>{v.value}</span>
                  <span className={q.vitalSub}>{v.sub}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : null}

        <nav className={q.lanes} aria-label="Queue views">
          {LANES.map((l) => {
            const n = counts[l.key];
            const on = view === l.key;
            return (
              <Link
                key={l.key}
                // The lane you are looking at takes you back to the whole queue.
                href={hrefOf(on ? 'all' : l.key)}
                className={q.lane}
                scroll={false}
                title={`${l.name}: ${l.meaning}`}
                {...(on ? { 'aria-current': 'page' as const } : {})}
                {...(n > 0 && l.tone ? { 'data-tone': l.tone } : {})}
                {...(n === 0 ? { 'data-empty': '' } : {})}
              >
                <span className={q.laneTop}>
                  <Glyph name={l.icon} size={18} className={q.laneGlyph} />
                  <span className={q.laneName}>{l.name}</span>
                  <LinkPending />
                </span>
                <span className={q.laneCount}>{n}</span>
                <span className={q.laneMeaning}>{l.meaning}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

/** One switch as Today shows it: its name, where it stands in a word, how that reads, and the page that changes it. */
interface Switch {
  readonly key: string;
  readonly name: string;
  readonly state: string;
  readonly lamp: 'on' | 'off' | 'warn' | 'bad';
  readonly href: string;
}

/**
 * How the exchange is set, in one line: every switch a person can throw, where it stands, and a way to the page that
 * changes it. Nothing is changed from here — each switch keeps its own guarded control, reason and audit event where
 * it lives. A switch whose page the operator may not open is not shown.
 */
export function Switchboard({
  board,
  held,
  may,
}: {
  board: DeskSwitchboard;
  /** Outgoing payments are held (RUNBOOKS `restore-fence`). */
  held: boolean;
  may: { readonly robot: boolean; readonly network: boolean; readonly traders: boolean; readonly system: boolean };
}) {
  const onOff = (on: boolean): Pick<Switch, 'state' | 'lamp'> => ({ state: on ? 'On' : 'Off', lamp: on ? 'on' : 'off' });
  const items: Switch[] = [
    { key: 'auto', name: 'Automatic prices', ...onOff(board.autoQuote), href: '/rates#automatic-prices' },
    { key: 'peer', name: 'Clients meet clients', ...onOff(board.peerMatching), href: '/rates#client-meetings' },
    ...(may.robot
      ? [
          { key: 'bhai', name: 'Bhai writes to people', state: board.outreach === 'ON' ? 'On' : board.outreach === 'DRY_RUN' ? 'Dry run' : 'Off', lamp: board.outreach === 'ON' ? ('on' as const) : board.outreach === 'DRY_RUN' ? ('warn' as const) : ('off' as const), href: '/robot-desk' },
          { key: 'bring', name: 'Bring a bhai', ...onOff(board.bringABhai), href: '/robot-desk' },
        ]
      : []),
    ...(may.traders ? [{ key: 'review', name: 'Traders approved by rule', ...onOff(board.autoReview), href: '/trader-desk?view=programme' }] : []),
    ...(may.network
      ? [
          { key: 'net', name: 'Transfers paid by', state: board.network === 'GASFREE' ? 'GasFree' : 'TRX deposits', lamp: 'on' as const, href: '/network' },
          { key: 'signer', name: 'Signer', state: board.signer ? 'Signing' : 'Stopped', lamp: board.signer ? ('on' as const) : ('bad' as const), href: '/network' },
        ]
      : []),
    ...(may.system
      ? [
          { key: 'new', name: 'New business', state: board.newBusinessPaused ? 'Paused' : 'Open', lamp: board.newBusinessPaused ? ('bad' as const) : ('on' as const), href: '/system' },
          { key: 'pay', name: 'Payouts', state: held ? 'Held' : 'Flowing', lamp: held ? ('bad' as const) : ('on' as const), href: '/system' },
        ]
      : []),
  ];
  return (
    <nav className={q.switches} aria-label="How the exchange is set">
      <span className={q.switchesName}>
        <Glyph name="control" size={18} />
        Switches
      </span>
      <ul className={q.switchesList}>
        {items.map((i) => (
          <li key={i.key}>
            <Link href={i.href} className={q.switchChip} data-lamp={i.lamp} title={`${i.name}: ${i.state}. Open where it is changed.`}>
              <i className={q.switchLamp} aria-hidden="true" />
              <span className={q.switchName}>{i.name}</span>
              <b className={q.switchState}>{i.state}</b>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
