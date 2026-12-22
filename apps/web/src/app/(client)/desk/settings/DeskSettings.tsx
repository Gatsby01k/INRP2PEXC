'use client';

import { useState } from 'react';
import type { DeskPriceView, DeskSummary } from '@inrp2p/traders';
import { useCommand } from '../../../../components/useCommand.tsx';
import w from '../../../../components/window/window.module.css';
import { setDeskStatusAction, updateDeskAction } from '../../../../server/actions/desks.ts';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { PriceBoard } from '../../_own/PriceBoard.tsx';
import f from '../../_own/front.module.css';
import t from '../../_own/papers.module.css';
import { Field, TextArea } from '../../_workspace/Field.tsx';
import { DeskNotice } from '../_ui/DeskNotice.tsx';
import { DeskStatus } from '../_ui/DeskStatus.tsx';
import { DeskTabs } from '../_ui/DeskTabs.tsx';
import { PageCard } from '../_ui/PageCard.tsx';
import { rate, sentence, usdt } from '../_ui/format.ts';
import shell from '../../shell.module.css';

const HANDLE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

const STATUS = {
  LIVE: { says: 'Taking deals', sub: 'Your page prices clients at once and your links work. Pausing takes no new deals; the ones already accepted carry on.' },
  PAUSED: { says: 'Paused', sub: 'Your page is up but takes no deals, and your links cannot be taken. Resume whenever you are ready.' },
  DRAFT: { says: 'Not open yet', sub: 'Nothing is public. Going live publishes your page and lets you send deal links.' },
  SUSPENDED: { says: 'Suspended by INRP2P', sub: 'No new deals until INRP2P lifts it. Deals already accepted carry on.' },
} as const;

/**
 * The desk as its clients meet it: its window with its sign and its board, the name on the sign as it is typed — open or
 * shut, with the key that changes it. Under the counter, what the administrator can change: the name, the description,
 * and the address while it is still a draft.
 */
export function DeskSettings({ desk, prices, host, canAdmin, approved }: { desk: DeskSummary; prices: Readonly<Record<'SELL_USDT' | 'BUY_USDT', DeskPriceView | null>>; host: string; canAdmin: boolean; approved: boolean }) {
  const [name, setName] = useState(desk.displayName);
  const [about, setAbout] = useState(desk.about ?? '');
  const [handle, setHandle] = useState(desk.handle);
  const edit = useCommand();
  const status = useCommand();
  const draft = desk.status === 'DRAFT';
  const live = desk.status === 'LIVE';
  const dirty = name.trim() !== desk.displayName || (about.trim() || null) !== desk.about || (draft && handle !== desk.handle);
  const handleOk = HANDLE.test(handle) && !handle.includes('--');
  const x = live && desk.pageHiddenReason !== null ? { says: 'Taking deals', sub: 'Your links work. Your page is hidden, and opens for nobody.' } : STATUS[desk.status];

  return (
    <>
      <OwnFront
        title="Page"
        name={name.trim() || desk.displayName}
        deskNo={desk.no}
        shut={!live}
        says={x.says}
        sub={x.sub}
        tag={<DeskStatus status={desk.status} />}
        cta={
          desk.status === 'SUSPENDED' ? null : canAdmin ? (
            <>
              {live ? (
                <button type="button" className={w.key} data-tone="paper" disabled={status.busy} onClick={() => void status.run('Pause your desk', (key) => setDeskStatusAction({ expectedVersion: desk.version, status: 'PAUSED' }, key))}>
                  Pause desk
                </button>
              ) : (
                <button type="button" className={w.key} data-tone="black" disabled={status.busy || (draft && !approved)} aria-busy={status.busy || undefined} onClick={() => void status.run(draft ? 'Go live' : 'Resume', (key) => setDeskStatusAction({ expectedVersion: desk.version, status: 'LIVE' }, key))}>
                  {draft ? 'Go live' : 'Resume deals'}
                </button>
              )}
              {status.error ? (
                <p className={f.error} role="alert">
                  {sentence(status.error)}
                </p>
              ) : null}
            </>
          ) : (
            <p className={f.error}>An administrator takes the desk live or pauses it.</p>
          )
        }
        board={
          <PriceBoard
            label="Your prices, as clients see them"
            prices={(['SELL_USDT', 'BUY_USDT'] as const).map((d) => {
              const p = prices[d];
              const on = live && (p?.offered ?? false);
              return {
                label: d === 'SELL_USDT' ? 'Buys USDT at' : 'Sells USDT at',
                figure: on && p?.rate ? rate(p.rate).replace('₹', '') : null,
                none: live ? 'Not offered now' : draft ? 'Shown once live' : 'Not shown now',
                note: on && p ? `${usdt(p.min, false)} – ${usdt(p.max)}` : null,
              };
            })}
          />
        }
        rail={<DeskTabs />}
      />
      <main className={shell.main}>
        <DeskNotice desk={desk} />
        {draft && !approved ? (
          <p className={shell.info} data-tone="warning">
            Your desk goes live once INRP2P has approved you as a trader.
          </p>
        ) : null}
        <section className={shell.card} aria-labelledby="details-title">
          <h2 id="details-title" className={shell.cardTitle}>
            What clients read
          </h2>
          <div className={t.form}>
            <Field label="Name clients see" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} disabled={!canAdmin} error={name.trim().length < 2 ? 'At least two characters.' : null} />
            <TextArea label="About your desk" maxLength={280} value={about} onChange={(e) => setAbout(e.target.value)} disabled={!canAdmin} placeholder="Mumbai OTC desk since 2019. IMPS and NEFT, 9 am to 11 pm." />
            <Field
              label="Address"
              value={handle}
              mono
              adornment={`${host}/`}
              maxLength={30}
              disabled={!canAdmin || !draft}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              hint={draft ? 'Fixed once your desk has gone live.' : 'Fixed: your clients already know it.'}
              error={draft && !handleOk ? '3–30 letters, digits and hyphens.' : null}
            />
            {edit.error ? (
              <p className={shell.error} role="alert">
                {sentence(edit.error)}
              </p>
            ) : null}
            {canAdmin ? (
              <button
                type="button"
                className={w.key}
                disabled={!dirty || edit.busy || name.trim().length < 2 || (draft && !handleOk)}
                aria-busy={edit.busy || undefined}
                onClick={() =>
                  void edit.run('Save your page', (key) =>
                    updateDeskAction({ expectedVersion: desk.version, displayName: name.trim(), about: about.trim() || null, ...(draft && handle !== desk.handle ? { handle } : {}) }, key),
                  )
                }
              >
                {edit.busy ? 'Saving…' : 'Save'}
              </button>
            ) : null}
          </div>
        </section>
      </main>
      <aside className={shell.aside} aria-label="Your address">
        <PageCard host={host} desk={desk} prices={prices} />
      </aside>
      {edit.dialog}
      {status.dialog}
    </>
  );
}
