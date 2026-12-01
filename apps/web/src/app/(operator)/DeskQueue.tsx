'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import type { QueueAction, QueueGroup, QueueGroupKey, QueueRow } from '@inrp2p/desk';
import type { DeskPeerBlock, DeskPeerView } from '@inrp2p/quotes';
import { Age, Countdown } from './_desk/clock.tsx';
import { Cell, type Column, DataTable } from './_desk/DataTable.tsx';
import { inr, inrCompact, marginNegative, marginText, rate, share, usdt, usdtCompact } from './_desk/format.ts';
import { Who } from './_book/parts.tsx';
import { Empty, Meter, Side } from './_desk/ui.tsx';
import { GROUP_TITLE } from './_desk/queue-labels.ts';
import q from './queue.module.css';
import d from './_desk/desk.module.css';

/** The desk's action hotkeys (UX_FLOWS §6). Each opens the row's panel on the section it names. */
const HOTKEYS: Record<string, string> = { q: 'quote', e: 'exception' };

const NEXT: Record<QueueAction, { label: string; key?: string; section: string } | null> = {
  QUOTE: { label: 'Quote', key: 'Q', section: 'quote' },
  RESOLVE_EXCEPTION: { label: 'Resolve', key: 'E', section: 'exception' },
  COPY_LINK: { label: 'Open quote', section: 'quote' },
  NONE: null,
};


const KIND_WORD: Record<QueueRow['subject']['kind'], string> = { REQUEST: 'request', QUOTE: 'quote', TRADE: 'deal' };

/**
 * The live work queue (UX_FLOWS W5): what needs the desk right now, grouped in a fixed priority order so critical
 * work is never buried, oldest first within each group. Rows are keyboard-driven — ↑/↓ or j/k to move, Enter to
 * open, and the row's own letter (Q, P, U, E) to open it on the step that letter names.
 */
export function DeskQueue({
  groups,
  peers = {},
  economics,
  selected,
  view,
  compact = false,
}: {
  groups: readonly QueueGroup[];
  /** ADR 0033: each waiting request's place in the clients' book, by request id. */
  peers?: Readonly<Record<string, DeskPeerView>>;
  economics: boolean;
  selected: string | null;
  view: QueueGroupKey | 'all';
  compact?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  // The row an operator just opened is the selected row from the click on, while its panel is read; the queue itself
  // stays as it is (selecting a row changes only the page's query, which shows no loading shape).
  const [opening, setOpening] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = useCallback(
    (rowId: string, section?: string) => {
      const next = new URLSearchParams(params.toString());
      next.set('row', rowId);
      if (section) next.set('do', section);
      else next.delete('do');
      setOpening(rowId);
      startTransition(() => router.push(`/?${next.toString()}`, { scroll: false }));
    },
    [params, router],
  );

  const shown = view === 'all' ? groups : groups.filter((g) => g.key === view);
  const peerOf = (r: QueueRow): DeskPeerView | null => (r.subject.kind === 'REQUEST' ? (peers[r.subject.id] ?? null) : null);
  const railOf = (key: QueueGroupKey): 'action' | 'danger' | null => (key === 'exception' ? 'danger' : key === 'needs_action' ? 'action' : null);
  const groupOf = new Map<string, QueueGroupKey>();
  for (const g of groups) for (const r of g.rows) groupOf.set(r.id, g.key);

  const amount = (r: QueueRow) => <Cell main={r.baseUsdt ? usdt(r.baseUsdt) : r.quoteInr ? inr(r.quoteInr) : '—'} {...(r.baseUsdt && r.quoteInr ? { sub: inr(r.quoteInr) } : {})} />;
  const margin = (r: QueueRow) =>
    r.margin || r.marginUsdt ? (
      <span className={q.margin} {...(marginNegative(r.margin, r.marginUsdt) ? { 'data-negative': '' } : {})}>
        {marginText(r.margin, r.marginUsdt)}
      </span>
    ) : (
      '—'
    );
  const next = (r: QueueRow) => {
    const n = NEXT[r.action];
    if (!n) return <span className={d.muted}>—</span>;
    const g = groupOf.get(r.id);
    return (
      <button type="button" className={q.next} data-tone={g === 'exception' ? 'danger' : g === 'needs_action' ? 'action' : 'plain'} onClick={() => open(r.id, n.section)}>
        {n.label}
        {n.key ? <kbd className={q.nextKey}>{n.key}</kbd> : null}
      </button>
    );
  };

  const columns: Column<QueueRow>[] = compact
    ? [
        {
          key: 'subject',
          header: 'Client',
          render: (r) => (
            <Cell
              main={
                <span className={d.row} style={{ flexWrap: 'nowrap' }}>
                  <Side direction={r.direction} />
                  {r.clientName}
                </span>
              }
              sub={`${r.subject.ref} · ${KIND_WORD[r.subject.kind]}`}
            />
          ),
        },
        { key: 'amount', header: 'Amount', align: 'right', render: amount },
        // Beside the panel the queue keeps who, how much, where it stands and the next move; the margin of the row
        // being worked is in the panel, and the full queue shows every row's.
        { key: 'status', header: 'Status', wrap: true, render: (r) => <Status row={r} group={groupOf.get(r.id)!} peer={peerOf(r)} economics={economics} /> },
        { key: 'next', header: 'Next', align: 'right', render: next },
      ]
    : [
        { key: 'subject', header: 'Client', width: '22%', render: (r) => <Who name={r.clientName} sub={`${r.subject.ref} · ${KIND_WORD[r.subject.kind]}`} size={34} /> },
        { key: 'side', header: 'Side', render: (r) => <Side direction={r.direction} /> },
        { key: 'usdt', header: 'USDT', align: 'right', render: (r) => (r.baseUsdt ? usdt(r.baseUsdt, { unit: false }) : '—') },
        { key: 'inr', header: 'INR', align: 'right', render: (r) => (r.quoteInr ? inr(r.quoteInr) : '—') },
        ...(economics
          ? ([
              {
                key: 'client',
                header: 'Client rate',
                align: 'right',
                render: (r: QueueRow) =>
                  r.clientRate ? (
                    <span title={r.subject.kind === 'REQUEST' ? 'What the client asked for' : 'Agreed client rate'}>
                      {r.subject.kind === 'REQUEST' ? <span className={d.muted}>asks </span> : null}
                      {rate(r.clientRate)}
                    </span>
                  ) : (
                    '—'
                  ),
              },
              { key: 'route', header: 'Route', align: 'right', render: (r: QueueRow) => (r.routeRate ? <span className={q.route}>{rate(r.routeRate)}</span> : '—') },
              { key: 'margin', header: 'Margin', align: 'right', render: margin },
            ] as Column<QueueRow>[])
          : []),
        { key: 'status', header: 'Status', render: (r) => <Status row={r} group={groupOf.get(r.id)!} peer={peerOf(r)} economics={economics} /> },
        { key: 'age', header: 'Age', align: 'right', render: (r) => <Age at={r.since} short /> },
        { key: 'next', header: 'Next', align: 'right', render: next },
      ];

  const empty = <Empty icon="check" title="Nothing waiting" body="Every request is priced and every deal is where it should be. New work shows up here by itself." />;

  return (
    <div data-testid="desk-queue" {...(pending ? { 'aria-busy': true } : {})}>
      <div className={q.table}>
        <DataTable<QueueRow>
          caption="Desk queue"
          label="Desk queue"
          columns={columns}
          {...(view === 'all' ? { groups: shown.map((g) => ({ key: g.key, title: GROUP_TITLE[g.key], rows: g.rows, ...(g.key === 'exception' ? { tone: 'danger' as const } : g.key === 'needs_action' ? { tone: 'brand' as const } : {}) })) } : { rows: shown.flatMap((g) => g.rows) })}
          rowKey={(r) => r.id}
          onOpen={(r) => open(r.id)}
          selectedKey={pending && opening ? opening : selected}
          rail={(r) => railOf(groupOf.get(r.id)!)}
          onRowKey={(r, key) => {
            const section = HOTKEYS[key];
            if (!section) return false;
            open(r.id, section);
            return true;
          }}
          empty={empty}
        />
      </div>
    </div>
  );
}

/** The row's state in words, plus the one figure that says how far along it is. */
function Status({ row, group, peer, economics }: { row: QueueRow; group: QueueGroupKey; peer: DeskPeerView | null; economics: boolean }) {
  const tone = group === 'exception' ? 'danger' : group === 'needs_action' ? 'brand' : undefined;
  const p = row.payout;
  // A request in a meeting is no longer waiting for a trader: a client is about to take it.
  const meeting = peer?.kind === 'MEETING';
  return (
    <span className={q.status}>
      <span className={q.statusText} {...(meeting ? { 'data-tone': 'brand' } : tone ? { 'data-tone': tone } : {})}>
        {meeting ? 'Meeting a client' : row.status}
      </span>
      {peer ? <PeerLine peer={peer} economics={economics} /> : null}
      {row.subject.kind === 'QUOTE' && row.expiresAt ? (
        <span className={q.progressText}>
          expires in <Countdown to={row.expiresAt} />
          {row.hasLink ? ' · link sent' : ''}
        </span>
      ) : null}
      {p && (group === 'settlement' || row.status === 'Payout remaining') ? (
        <span className={q.progress}>
          <Meter
            size="sm"
            label={`${p.asset === 'INR' ? inr(p.paid) : usdt(p.paid)} of ${p.asset === 'INR' ? inr(p.obligation) : usdt(p.obligation)} paid`}
            parts={[
              { value: share(p.paid, p.obligation, p.asset), tone: 'success' },
              { value: Math.max(0, share(p.committed, p.obligation, p.asset) - share(p.paid, p.obligation, p.asset)), tone: 'flight' },
            ]}
          />
          <span className={q.progressText}>
            {p.asset === 'INR' ? `${inrCompact(p.paid)} of ${inrCompact(p.obligation)}` : `${usdtCompact(p.paid)} of ${usdtCompact(p.obligation)}`}
          </span>
        </span>
      ) : null}
    </span>
  );
}

const BLOCK_WORD: Record<DeskPeerBlock, string> = {
  PAUSED: 'paused, missed a start',
  STRIKES: 'out, 3 strikes this week',
  NO_BANK: 'no bank account',
  NO_WALLET: 'no wallet',
  INACTIVE: 'account not active',
  TRADER: 'trades as a trader',
  BUSY: 'in another deal',
  SAME_OWNER: 'same owner',
};

/**
 * ADR 0033: where a waiting request stands against the other clients' side — crossing one now, how far it is from the
 * nearest and the price it meets it at, in a meeting, or why the best price there cannot meet anyone. Rates are the
 * client's own, all-in, exactly as its screen shows them; without economics the line keeps the who and the state.
 */
function PeerLine({ peer, economics }: { peer: DeskPeerView; economics: boolean }) {
  switch (peer.kind) {
    case 'READY':
      return (
        <span className={q.peer} data-kind="ready" title={`Both prices cross: this client can meet ${peer.otherRef} now, at ${rate(peer.rate)} all-in.`}>
          <PeerGlyph kind="ready" />
          <span>
            Crosses {peer.otherRef}
            {economics ? <> · {rate(peer.rate)}</> : null}
          </span>
        </span>
      );
    case 'GAP': {
      const other = `${peer.otherRef} ${peer.otherAtMarket ? 'at the market' : 'at its own price'}, ${rate(peer.otherRate)}`;
      return (
        <span
          className={q.peer}
          data-kind="gap"
          title={
            economics
              ? `${other}. This client meets it at ${rate(peer.meetsAt)}${peer.middleAt ? `, or in the middle at ${rate(peer.middleAt)} if the other says yes too — both are offered on its screen` : peer.shown ? ' — offered on its screen, one tap away' : ' — not offered: over 5% from its own price'}.`
              : `${peer.otherRef} is on the other side; the prices do not cross yet.`
          }
        >
          <PeerGlyph kind="gap" />
          {economics ? (
            <span>
              <b className={q.peerFigure}>{peer.gapPercent}%</b> from {peer.otherRef} ·{' '}
              {peer.middleAt ? (
                <>
                  middle <b className={q.peerFigure}>{rate(peer.middleAt)}</b> offered
                </>
              ) : (
                <>
                  {peer.shown ? 'offered' : 'meets'} at <b className={q.peerFigure}>{rate(peer.meetsAt)}</b>
                </>
              )}
            </span>
          ) : (
            <span>Apart from {peer.otherRef}</span>
          )}
        </span>
      );
    }
    case 'MEETING':
      return (
        <span
          className={q.peer}
          data-kind="meeting"
          title={`${peer.role === 'TAKER' ? `This client met ${peer.otherRef}` : `${peer.otherRef} met this client`}${peer.halfway ? ' in the middle' : ''}; ${peer.role === 'TAKER' ? 'the other client has' : 'it has'} until then to start.`}
        >
          <PeerGlyph kind="ready" />
          <span>
            {peer.role === 'TAKER' ? <>Met {peer.otherRef}</> : <>{peer.otherRef} met this</>}
            {peer.halfway ? ' in the middle' : ''}
            {economics ? <> at {rate(peer.rate)}</> : null} · start in <Countdown to={peer.until} warnBelow={600} expiredLabel="now" />
          </span>
        </span>
      );
    case 'BLOCKED':
      return (
        <span className={q.peer} data-kind="blocked" title={`${peer.otherRef} is the best price on the other side, but it cannot meet anyone now.`}>
          <PeerGlyph kind="blocked" />
          <span>
            {peer.otherRef} can’t meet · {BLOCK_WORD[peer.reason]}
          </span>
        </span>
      );
  }
}

/** Two clients as two dots: joined when they cross or meet, a gap between when apart, cut when one cannot meet. */
function PeerGlyph({ kind }: { kind: 'ready' | 'gap' | 'blocked' }) {
  return (
    <svg className={q.peerGlyph} width="18" height="8" viewBox="0 0 18 8" aria-hidden="true">
      <circle cx="3" cy="4" r="2.5" fill="currentColor" />
      <circle cx="15" cy="4" r="2.5" fill={kind === 'blocked' ? 'none' : 'currentColor'} stroke="currentColor" strokeWidth="1.2" />
      {kind === 'ready' ? <path d="M5 4h8" stroke="currentColor" strokeWidth="1.6" /> : null}
      {kind === 'gap' ? <path d="M5.5 4h2.5M10 4h2.5" stroke="currentColor" strokeWidth="1.4" /> : null}
      {kind === 'blocked' ? <path d="M7.5 1.5l3 5" stroke="currentColor" strokeWidth="1.4" /> : null}
    </svg>
  );
}
