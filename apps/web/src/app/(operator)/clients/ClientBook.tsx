'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientBookRow } from '@inrp2p/desk';
import { useCommand } from '../../../components/useCommand.tsx';
import { type TrashOutcome, restoreClientsAction, trashClientsAction } from '../../../server/actions/desk.ts';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { intoTrash, outOfTrash } from './[clientId]/TrashAccount.tsx';
import { Coin } from '../../../components/Coin.tsx';
import { Ago } from '../_desk/clock.tsx';
import { Cell, type Column, DataTable } from '../_desk/DataTable.tsx';
import { date, marginNegative, marginText, rate, titleCase, usdt, usdtCompact } from '../_desk/format.ts';
import { Icon } from '../_desk/icons.tsx';
import { Chip, Empty } from '../_desk/ui.tsx';
import { Who, bookStyles as b, flagOf, placeText } from '../_book/parts.tsx';
import d from '../_desk/desk.module.css';
import t from './trash.module.css';

const hasMargin = (c: ClientBookRow) => /[1-9]/.test(`${c.marginGenerated ?? ''}${c.marginGeneratedUsdt ?? ''}`);

const accounts = (n: number) => `${n} account${n === 1 ? '' : 's'}`;

/** "Acme, Konkan and Coastal", or for many "Acme, Konkan and 12 more": the outcome stays one line or two. */
const listed = (names: readonly string[]) => {
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
};

/** A tick box the size of a thumb, for one row or for every row shown. */
function Pick({ label, checked, mixed = false, onChange }: { label: string; checked: boolean; mixed?: boolean; onChange: (v: boolean) => void }) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <label className={t.pick}>
      <input ref={box} type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/**
 * ADR 0046: the bar for the ticked rows — move them to the trash, or out of it — with one reason for all of them. Each
 * account goes on its own: one with a deal still moving stays, says why, and the rest go.
 */
function TrashBar({ chosen, names, restoring, onDone, onClear }: { chosen: readonly string[]; names: ReadonlyMap<string, string>; restoring: boolean; onDone: (moved: readonly string[]) => void; onClear: () => void }) {
  const cmd = useCommand();
  // The names as they were when pressed: a moved account leaves the rows the bar is given.
  const [outcome, setOutcome] = useState<(TrashOutcome & { readonly names: ReadonlyMap<string, string> }) | null>(null);
  // The bar floats over the book; the room under the book is the bar's height, so its last row can be scrolled clear.
  const [room, setRoom] = useState(0);
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const seen = new ResizeObserver(() => setRoom(el.offsetHeight));
    seen.observe(el);
    return () => {
      seen.disconnect();
      setRoom(0);
    };
  }, []);
  const n = chosen.length;
  const who = (id: string) => names.get(id) ?? outcome?.names.get(id) ?? 'An account';
  const show = (o: TrashOutcome, named: ReadonlyMap<string, string>) => {
    onDone(o.moved);
    // All of them went: the toast says so, and the bar is done. One that stayed keeps the bar open, with why.
    if (o.stayed.length === 0) {
      setOutcome(null);
      onClear();
    } else setOutcome({ ...o, names: named });
  };
  if (n === 0 && !outcome && !cmd.error) return null;
  return (
    <>
      <div aria-hidden="true" style={{ height: room ? `calc(${room}px + var(--space-4))` : 0 }} />
      <div ref={measure} className={t.bar} role="region" aria-label={restoring ? 'Restore the ticked accounts' : 'Move the ticked accounts to the trash'} data-testid="trash-bar">
        {outcome ? (
          <div className={t.outcome} role="status">
            <span>
              {outcome.moved.length > 0 ? `${restoring ? 'Restored' : 'Moved to the trash'}: ${listed(outcome.moved.map(who))}.` : null}
              {outcome.stayed.length > 0 ? ` ${outcome.moved.length > 0 ? `${outcome.stayed.length} stayed` : outcome.stayed.length === 1 ? 'It stayed' : `All ${outcome.stayed.length} stayed`}:` : null}
            </span>
            {outcome.stayed.length > 0 ? (
              <ul>
                {outcome.stayed.map((x) => (
                  <li key={x.clientId}>
                    {who(x.clientId)} — {x.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {cmd.error ? (
          <p className={d.errorLine} role="alert">
            {cmd.error}
          </p>
        ) : null}
        <div className={t.barRow}>
          {n > 0 ? (
            <span className={t.barCount}>
              <b>{n}</b>
              {`${n === 1 ? who(chosen[0]!) : accounts(n)} ticked`}
            </span>
          ) : (
            <span className={t.barCount} />
          )}
          {n > 0 ? (
            <GuardedAction
              label={restoring ? `Restore ${n === 1 ? 'it' : `all ${n}`}` : `Move ${n === 1 ? 'it' : `all ${n}`} to the trash`}
              confirmLabel={restoring ? `Restore ${n === 1 ? who(chosen[0]!) : accounts(n)}` : `Move ${n === 1 ? who(chosen[0]!) : accounts(n)} to the trash`}
              trigger={restoring ? 'primary' : 'danger'}
              tone={restoring ? 'neutral' : 'danger'}
              stepUp
              busy={cmd.busy}
              reasonLabel={restoring ? 'Why they come back' : 'Why'}
              placeholder={restoring ? 'e.g. moved by mistake' : 'e.g. the owner’s own test accounts'}
              consequence={
                n === 1
                  ? (restoring ? outOfTrash : intoTrash)(who(chosen[0]!))
                  : restoring
                    ? 'They come back as they were, and their people can sign in again. One that trades stays offline until it switches on, and its desk comes back paused.'
                    : 'They leave every list and every figure of the desk. Their people are signed out and cannot use the exchange; their open requests and offers are withdrawn; one that trades goes offline and its desk closes. Deals, money and history stay as they are. The Trash keeps them, and Restore brings any one back.'
              }
              onConfirm={async (reason) => {
                setOutcome(null);
                const named = new Map(chosen.map((id) => [id, who(id)] as const));
                const one = n === 1 ? who(chosen[0]!) : null;
                const out = await cmd.run(restoring ? (one ? `${one} restored` : 'Restored from the trash') : one ? `${one} moved to the trash` : 'Moved to the trash', (key) =>
                  restoring ? restoreClientsAction({ clientIds: [...chosen], note: reason }, key) : trashClientsAction({ clientIds: [...chosen], reason }, key));
                if (out.ok) {
                  show(out.result, named);
                  return true;
                }
                const stayed = out.details?.stayed;
                if (Array.isArray(stayed) && chosen.length > 1) {
                  cmd.clearError();
                  show({ moved: [], stayed: stayed as TrashOutcome['stayed'] }, named);
                }
                return false;
              }}
              testId={restoring ? 'restore-ticked' : 'trash-ticked'}
            />
          ) : null}
          <button
            type="button"
            className={t.barLink}
            onClick={() => {
              setOutcome(null);
              cmd.clearError();
              onClear();
            }}
          >
            {n > 0 ? 'Clear' : 'Close'}
          </button>
        </div>
        {/* The step-up sheet opens in the bar, where the press was. */}
        {cmd.dialog}
      </div>
    </>
  );
}

/**
 * The dealer's book (brief "Clients"): who the clients are, what they usually do, what is in flight, what they have
 * traded and what they have made the desk — economics only for the roles that see it. Not a CRM: one row per client,
 * one click to their page, one to open a request. A status is said only when it is not the ordinary one.
 *
 * With `client:trash` (ADR 0046) each row has a tick, and the ticked ones go to the trash together; the Trash view lists
 * them instead — when, by whom and why — and its ticks bring them back.
 */
export function ClientBook({ rows, economics, canRequest, filtered, trash = false, canTrash = false }: { rows: readonly ClientBookRow[]; economics: boolean; canRequest: boolean; filtered: boolean; trash?: boolean; canTrash?: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const shown = rows.map((c) => c.clientId);
  const chosen = shown.filter((id) => picked.has(id));
  const names = new Map(rows.map((c) => [c.clientId, c.name] as const));
  const [barOpen, setBarOpen] = useState(false);
  const toggle = (id: string, on: boolean) => {
    setPicked((p) => {
      const next = new Set(p);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
    if (on) setBarOpen(true);
  };
  const pickColumn: Column<ClientBookRow>[] = canTrash
    ? [
        {
          key: 'pick',
          header: (
            <Pick
              label={chosen.length === shown.length ? 'Untick every client shown' : 'Tick every client shown'}
              checked={shown.length > 0 && chosen.length === shown.length}
              mixed={chosen.length > 0 && chosen.length < shown.length}
              onChange={(on) => {
                setPicked(on ? new Set(shown) : new Set());
                if (on) setBarOpen(true);
              }}
            />
          ),
          width: 44,
          render: (c) => <Pick label={`Tick ${c.name}`} checked={picked.has(c.clientId)} onChange={(on) => toggle(c.clientId, on)} />,
        },
      ]
    : [];
  const bar =
    canTrash && (barOpen || chosen.length > 0) ? (
      <TrashBar
        chosen={chosen}
        names={names}
        restoring={trash}
        onDone={(moved) => setPicked((p) => new Set([...p].filter((id) => !moved.includes(id))))}
        onClear={() => {
          setPicked(new Set());
          setBarOpen(false);
        }}
      />
    ) : null;

  if (trash) {
    const trashColumns: Column<ClientBookRow>[] = [
      ...pickColumn,
      {
        key: 'client',
        header: 'Account',
        width: '28%',
        render: (c) => (
          <span className={d.row} style={{ flexWrap: 'nowrap', gap: 'var(--space-3)' }}>
            <Who name={c.name} href={`/clients/${c.clientId}`} sub={c.ref} tone="quiet" />
            {c.testAccount ? <Chip>test</Chip> : null}
          </span>
        ),
      },
      { key: 'why', header: 'Why', wrap: true, render: (c) => <span className={t.reason}>{c.trash?.reason ?? '—'}</span> },
      { key: 'by', header: 'Moved by', render: (c) => <Cell main={c.trash?.by ?? '—'} sub={c.trash ? date(c.trash.at) : undefined} /> },
      { key: 'when', header: 'When', align: 'right', render: (c) => (c.trash ? <Ago at={c.trash.at} /> : '—') },
      {
        key: 'volume',
        header: 'Traded',
        align: 'right',
        render: (c) => (c.completedTrades > 0 ? <Cell main={usdt(c.completedVolume)} sub={`${c.completedTrades} completed`} /> : <span className={d.muted} data-empty="">—</span>),
      },
    ];
    return (
      <>
        <section className={`${b.sheet} ${b.bookTable}`} aria-label="Accounts in the trash">
          <DataTable<ClientBookRow>
            caption="The trash"
            label="Accounts in the trash"
            columns={trashColumns}
            rows={rows}
            rowKey={(c) => c.clientId}
            onOpen={(c) => router.push(`/clients/${c.clientId}`)}
            testId="trash-book"
            empty={<Empty title={filtered ? 'Nobody here' : 'The trash is empty'} body={filtered ? 'No account in the trash matches this search.' : 'Accounts moved to the trash wait here, off every list and every figure. Restore brings one back as it was.'} />}
          />
        </section>
        {bar}
      </>
    );
  }

  const columns: Column<ClientBookRow>[] = [
    ...pickColumn,
    {
      key: 'client',
      header: 'Client',
      width: '30%',
      render: (c) => (
        <span className={d.row} style={{ flexWrap: 'nowrap', gap: 'var(--space-3)' }}>
          <Who name={c.name} href={`/clients/${c.clientId}`} sub={`${c.ref} · KYC ${titleCase(c.kycStatus).toLowerCase()}`} {...(c.status !== 'ACTIVE' ? { tone: 'quiet' as const } : {})} />
          {c.status !== 'ACTIVE' ? (
            <Chip tone="danger" glyph="closed">
              suspended
            </Chip>
          ) : null}
          {/* ADR 0045: left out of the Pult's real-business figures. */}
          {c.testAccount ? <Chip>test</Chip> : null}
        </span>
      ),
    },
    {
      key: 'typical',
      header: 'Usually',
      render: (c) =>
        c.typicalDirection ? (
          <span className={b.usually}>
            <span className={b.coins} aria-hidden="true">
              <Coin currency={c.typicalDirection === 'SELL_USDT' ? 'USDT' : 'INR'} size={22} />
              <Coin currency={c.typicalDirection === 'SELL_USDT' ? 'INR' : 'USDT'} size={22} />
            </span>
            <Cell main={c.typicalDirection === 'SELL_USDT' ? 'Sells USDT' : 'Buys USDT'} sub={c.typicalSize ? `~${usdtCompact(c.typicalSize)}` : undefined} />
          </span>
        ) : (
          <span className={d.muted} data-empty="">—</span>
        ),
    },
    {
      key: 'open',
      header: 'Open',
      align: 'right',
      render: (c) => (
        <span className={b.count} data-tone={c.openTrades > 0 ? 'brand' : 'zero'}>
          {c.openTrades}
        </span>
      ),
    },
    {
      key: 'volume',
      header: 'Traded',
      align: 'right',
      render: (c) =>
        c.completedTrades > 0 ? (
          <Cell main={usdt(c.completedVolume)} sub={`${c.completedTrades} completed`} />
        ) : (
          <span className={d.muted} data-empty="">—</span>
        ),
    },
    ...(economics
      ? ([
          { key: 'rate', header: 'Last rate', align: 'right', render: (c: ClientBookRow) => (c.lastRate ? rate(c.lastRate) : <span className={d.muted} data-empty="">—</span>) },
          {
            key: 'margin',
            header: 'Margin made',
            align: 'right',
            render: (c: ClientBookRow) =>
              hasMargin(c) && c.marginGenerated !== undefined ? (
                <span className={marginNegative(c.marginGenerated, c.marginGeneratedUsdt) ? d.negative : d.positive}>
                  {marginText(c.marginGenerated, /[1-9]/.test(c.marginGeneratedUsdt ?? '') ? c.marginGeneratedUsdt : null)}
                </span>
              ) : (
                <span className={d.muted} data-empty="">—</span>
              ),
          },
        ] as Column<ClientBookRow>[])
      : []),
    { key: 'last', header: 'Last trade', align: 'right', render: (c) => (c.lastActivityAt ? <Ago at={c.lastActivityAt} /> : <span className={d.muted}>never</span>) },
    {
      key: 'joined',
      header: 'Joined',
      align: 'right',
      render: (c) => (
        <Cell
          main={date(c.joinedAt)}
          sub={c.firstPlace ? <span title={placeText(c.firstPlace) ?? undefined}>{flagOf(c.firstPlace.country)} {c.firstPlace.city ?? placeText(c.firstPlace)}</span> : <Ago at={c.joinedAt} />}
        />
      ),
    },
    ...(canRequest
      ? ([
          {
            key: 'act',
            header: '',
            align: 'right',
            render: (c: ClientBookRow) =>
              c.status === 'ACTIVE' ? (
                <Link href={`/clients/${c.clientId}#new-request`} className={b.rowAction}>
                  <Icon name="plus" size={12} />
                  Request
                </Link>
              ) : null,
          },
        ] as Column<ClientBookRow>[])
      : []),
  ];
  return (
    <>
      <section className={`${b.sheet} ${b.bookTable}`} aria-label="Client book">
        <DataTable<ClientBookRow>
          caption="Clients"
          label="Clients"
          columns={columns}
          rows={rows}
          rowKey={(c) => c.clientId}
          onOpen={(c) => router.push(`/clients/${c.clientId}`)}
          dim={(c) => c.status === 'SUSPENDED'}
          empty={<Empty title={filtered ? 'Nobody here' : 'No clients yet'} body={filtered ? 'No client matches this view or search. Client names match from the start.' : 'Clients appear here when they sign up or the desk adds them.'} />}
        />
      </section>
      {bar}
    </>
  );
}
