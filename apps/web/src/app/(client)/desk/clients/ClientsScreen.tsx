'use client';

import { useMemo, useState } from 'react';
import type { DeskClientRow } from '@inrp2p/quotes';
import { useCommand } from '../../../../components/useCommand.tsx';
import w from '../../../../components/window/window.module.css';
import { dayMonth } from '../../../../i18n/clock.ts';
import { setDeskClientAction } from '../../../../server/actions/desks.ts';
import t from '../../_own/papers.module.css';
import { EmptyState } from '../../_workspace/EmptyState.tsx';
import { Field, TextArea } from '../../_workspace/Field.tsx';
import { Sheet } from '../../_workspace/Sheet.tsx';
import { type RingState, StateRing } from '../../_workspace/StateRing.tsx';
import tag from '../../_workspace/workspace.module.css';
import { sentence, usdt } from '../_ui/format.ts';
import shell from '../../shell.module.css';

type Filter = 'ALL' | 'ACTIVE' | 'BLOCKED';
const SOURCE: Record<string, string> = { PAGE: 'your page', LINK: 'a deal link', INVITE: 'an invitation' };
const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: 'ALL', label: 'Everyone' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'BLOCKED', label: 'Blocked' },
];

const stateOf = (c: DeskClientRow): { label: string; tone: string; ring: RingState } =>
  c.status === 'BLOCKED'
    ? { label: 'Blocked', tone: 'neutral', ring: 'off' }
    : c.openDeals > 0
      ? { label: 'Dealing now', tone: 'turn', ring: 'turn' }
      : c.asking
        ? { label: 'Asking', tone: 'waiting', ring: 'wait' }
        : { label: 'Active', tone: 'live', ring: 'live' };

/** What a client did with the desk so far, in one line. */
const dealt = (c: DeskClientRow) => (c.completedDeals > 0 ? `${c.completedDeals} ${c.completedDeals === 1 ? 'deal' : 'deals'}, ${usdt(c.completedUsdt)}` : 'No finished deals yet');

function ClientSheet({ client, onClose, canCommit }: { client: DeskClientRow | null; onClose: () => void; canCommit: boolean }) {
  const [maxDeal, setMaxDeal] = useState(client?.maxDeal?.replace(/\.?0+$/, '') ?? '');
  const [note, setNote] = useState(client?.note ?? '');
  const [confirmBlock, setConfirmBlock] = useState(false);
  const { run, busy, error, dialog } = useCommand();
  if (!client) return null;
  const blocked = client.status === 'BLOCKED';
  const dirty = (maxDeal || null) !== (client.maxDeal?.replace(/\.?0+$/, '') ?? null) || (note.trim() || null) !== client.note;

  const save = async (patch: { status?: 'ACTIVE' | 'BLOCKED' }) => {
    const out = await run(patch.status === 'BLOCKED' ? `Block ${client.name}` : patch.status === 'ACTIVE' ? `Unblock ${client.name}` : `Save ${client.name}`, (key) =>
      setDeskClientAction({ clientId: client.clientId, expectedVersion: client.version, ...patch, ...(dirty ? { maxDeal: maxDeal.trim() || null, note: note.trim() || null } : {}) }, key),
    );
    if (out.ok) onClose();
  };

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        locked={busy}
        eyebrow={blocked ? 'Blocked client' : 'Client'}
        title={client.name}
        description={`Came through ${SOURCE[client.source] ?? 'your desk'} on ${dayMonth(client.since)}.`}
        footer={
          <button type="button" className={w.key} disabled={!canCommit || !dirty || busy} aria-busy={busy || undefined} onClick={() => void save({})}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        }
      >
        <div className={t.form}>
          <dl className={w.fields}>
            <div className={w.field}>
              <dt>Finished deals</dt>
              <dd className={w.num}>{client.completedDeals}</dd>
            </div>
            <div className={w.field}>
              <dt>Volume with you</dt>
              <dd className={w.num}>{usdt(client.completedUsdt)}</dd>
            </div>
            <div className={w.field}>
              <dt>Open now</dt>
              <dd>{client.openDeals > 0 ? `${client.openDeals} deal${client.openDeals === 1 ? '' : 's'}` : client.asking ? 'Looking at your price' : 'Nothing'}</dd>
            </div>
          </dl>
          <Field label="Largest deal with this client" hint="Leave empty for your page’s own limits." inputMode="decimal" adornment="USDT" value={maxDeal} onChange={(e) => setMaxDeal(e.target.value.replace(/[^0-9.]/g, ''))} disabled={!canCommit} />
          <TextArea label="Note" hint="Only your desk sees it." maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={!canCommit} placeholder="Pays from HDFC, prefers IMPS, Telegram @ravi" />
          <section className={t.stop} aria-label={blocked ? 'Unblock' : 'Block'}>
            <p>
              {blocked
                ? 'This client cannot get your prices or take your links. Deals already accepted ran to their end.'
                : 'Blocking stops new deals at once: a price the client holds and links it took are withdrawn. Deals already accepted run to their end.'}
            </p>
            {!canCommit ? null : blocked ? (
              <button type="button" className={w.key} data-tone="paper" data-size="sm" disabled={busy} onClick={() => void save({ status: 'ACTIVE' })}>
                Unblock
              </button>
            ) : confirmBlock ? (
              <div className={t.keys} data-close="">
                <button type="button" className={w.key} data-tone="black" data-size="sm" disabled={busy} onClick={() => void save({ status: 'BLOCKED' })}>
                  Block {client.name}
                </button>
                <button type="button" className={w.key} data-tone="paper" data-size="sm" onClick={() => setConfirmBlock(false)}>
                  Keep dealing
                </button>
              </div>
            ) : (
              <button type="button" className={w.key} data-tone="paper" data-size="sm" onClick={() => setConfirmBlock(true)}>
                Block client
              </button>
            )}
          </section>
          {error ? (
            <p className={shell.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
        </div>
      </Sheet>
      {dialog}
    </>
  );
}

/** The desk's clients as the lines of its book: when each last dealt, through what it came, how much, and what it does now. One opens in a sheet. */
export function ClientsScreen({ clients, canCommit }: { clients: readonly DeskClientRow[]; canCommit: boolean }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [open, setOpen] = useState<string | null>(null);
  const shown = useMemo(() => clients.filter((c) => (filter === 'ALL' || c.status === filter) && c.name.toLowerCase().includes(q.trim().toLowerCase())), [clients, q, filter]);
  const blocked = clients.filter((c) => c.status === 'BLOCKED').length;
  const count: Record<Filter, number> = { ALL: clients.length, ACTIVE: clients.length - blocked, BLOCKED: blocked };
  const current = clients.find((c) => c.clientId === open) ?? null;

  return (
    <main className={shell.main}>
      <section className={`${shell.card} ${t.book}`} aria-label="Clients">
        {clients.length === 0 ? (
          <EmptyState title="No clients yet" body="A client becomes yours the first time it asks your page for a price or takes a deal link you sent." />
        ) : (
          <>
            <div className={t.sift}>
              <div className={t.filters} role="group" aria-label="Show">
                {FILTERS.map((f) => (
                  <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                    {f.label} <span>{count[f.key]}</span>
                  </button>
                ))}
              </div>
              <Field label={<span className="ix-visually-hidden">Search clients</span>} placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
            </div>
            <div className={t.part}>
              <ul>
                {shown.map((c) => {
                  const s = stateOf(c);
                  return (
                    <li key={c.clientId}>
                      <button type="button" className={t.line} data-done="" onClick={() => setOpen(c.clientId)}>
                        {c.lastDealAt ? <time dateTime={c.lastDealAt}>{dayMonth(c.lastDealAt)}</time> : <time dateTime={c.since}>New</time>}
                        <span className={t.what}>
                          <b>{c.name}</b>
                          <small>
                            by {SOURCE[c.source] ?? 'your desk'}
                            {c.maxDeal ? `, up to ${usdt(c.maxDeal)}` : ''}
                          </small>
                        </span>
                        <span className={t.step}>
                          {dealt(c)}
                          {c.note ? <small>{c.note}</small> : null}
                        </span>
                        <span className={t.end}>
                          <span className={tag.pill} data-tone={s.tone}>
                            <StateRing state={s.ring} className={tag.pillIcon} />
                            {s.label}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {shown.length === 0 ? <p className={`${t.under} ${t.quiet}`}>No client matches.</p> : null}
            </div>
          </>
        )}
      </section>
      {current ? <ClientSheet key={`${current.clientId}:${current.version}`} client={current} onClose={() => setOpen(null)} canCommit={canCommit} /> : null}
    </main>
  );
}
