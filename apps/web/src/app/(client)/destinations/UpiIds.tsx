'use client';

import { useEffect, useState } from 'react';
import type { ClientUpiId } from '@inrp2p/portal';
import { CopyButton } from '@inrp2p/ui';
import { formatInr } from '@inrp2p/ui/format';
import { Money } from '@inrp2p/kernel';
import { ConfirmPanel, SecondFactorNeeded } from '../../../components/Confirm.tsx';
import { UpiMark } from '../../../components/PayMarks.tsx';
import { amountField } from '../../../components/amount-field.ts';
import w from '../../../components/window/window.module.css';
import { BANK_WORDS } from '../../../content/window/bank.ts';
import { UPI_WORDS } from '../../../content/window/upi.ts';
import { say } from '../../../i18n/lang.ts';
import { addUpiIdAction, updateUpiIdAction } from '../../../server/actions/upi.ts';
import { useLang } from '../../../components/window/words.tsx';
import { Field } from '../_workspace/Field.tsx';
import { ArchiveIcon, SettingsIcon } from '../_workspace/icons.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { useGuarded } from '../_workspace/useGuarded.ts';
import { ArchiveDialog, type ArchiveTarget } from './ArchiveDialog.tsx';
import { AddKey, CardMenu, List, NoneYet, State } from './parts.tsx';
import shell from '../shell.module.css';
import d from './destinations.module.css';
import add from './add.module.css';

/** UPI's own ceiling for one payment between two people. */
const UPI_MAX = '100000';
const VPA = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9.-]{1,63}$/;
const rupees = (amount: string) => formatInr(Money.parse(amount, 'INR'));
/** What a UPI ID takes, a payment and a day, until a deal paid to it is confirmed (ADR 0030; `UPI_FIRST_DEAL_MAX_MINOR`). */
const FIRST_DEALS = '₹25,000';

/**
 * A client's UPI IDs (ADR 0029): the addresses it is paid to and pays from by UPI, each its own, with no bank details
 * needed. One it adds is ready at once (ADR 0030): every buyer's UPI app shows the name the address is registered under, and
 * the buyer checks it is the client's before paying. Up to ₹25,000 until a deal to it is confirmed, then its own limits; a
 * buyer who sees another name pauses it for INRP2P. The same list on Bank and wallet and, for a trader, on its settlement
 * details.
 */
export function UpiIds({ upiIds, isAdmin, holderName, clientName }: { upiIds: readonly ClientUpiId[]; isAdmin: boolean; holderName: string; clientName: string }) {
  const x = BANK_WORDS[useLang()];
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ClientUpiId | null>(null);
  const [archiving, setArchiving] = useState<ArchiveTarget | null>(null);
  const shown = upiIds.filter((u) => u.status !== 'ARCHIVED');

  return (
    <>
      <List id="upi-title" title={x.upi.title} about={x.upi.about} add={isAdmin ? <AddKey onClick={() => setAdding(true)}>{x.upi.add}</AddKey> : null}>
        {shown.map((u) => (
          <Upi
            key={u.id}
            upi={u}
            {...(isAdmin && u.status !== 'REJECTED' ? { onEdit: () => setEditing(u), onArchive: () => setArchiving({ kind: 'upi', id: u.id, name: u.vpa, pending: u.status === 'PENDING_REVIEW' }) } : {})}
          />
        ))}
        {shown.length === 0 ? <NoneYet>{isAdmin ? x.upi.none : `${x.upi.none} ${say(x.askAdmin, { name: clientName })}`}</NoneYet> : null}
      </List>
      <AddUpiSheet open={adding} onClose={() => setAdding(false)} holderName={holderName} first={shown.length === 0} />
      <LimitsSheet upi={editing} onClose={() => setEditing(null)} />
      <ArchiveDialog target={archiving} onClose={() => setArchiving(null)} />
    </>
  );
}

/** One UPI ID, under the plate a shop's counter shows it by: the address to check, whose it is, and what it takes. */
function Upi({ upi: u, onEdit, onArchive }: { upi: ClientUpiId; onEdit?: () => void; onArchive?: () => void }) {
  const x = BANK_WORDS[useLang()];
  const payment = rupees(u.perPaymentLimit);
  const ready = u.status === 'ACTIVE';
  const paused = u.status === 'PENDING_REVIEW';
  const menu = [
    ...(onEdit && ready ? [{ label: x.limits, icon: <SettingsIcon />, onSelect: onEdit }] : []),
    ...(onArchive ? [{ label: paused ? x.withdraw : x.archive, icon: <ArchiveIcon />, onSelect: onArchive, tone: 'danger' as const }] : []),
  ];
  const note = ready ? (u.nameConfirmed ? x.upiConfirmed : say(x.upiFirst, { first: FIRST_DEALS, payment })) : paused ? x.upiPaused : u.reviewNote ? `${u.reviewNote}. ${x.upiRefused}` : x.upiRefused;
  return (
    <li className={d.row} data-state={u.status.toLowerCase()}>
      <span className={d.plate} aria-hidden="true">
        <UpiMark />
      </span>
      <div>
        <span className={d.address}>
          <b>{u.vpa}</b>
          <CopyButton value={u.vpa} label={`UPI ID ${u.vpa}`} />
        </span>
        <small>{u.verifiedName ?? u.holderName}</small>
        <small className={w.num}>{u.dailyLimit ? say(x.upiLimitDay, { payment, day: rupees(u.dailyLimit) }) : say(x.upiLimit, { payment })}</small>
      </div>
      <span className={d.rowEnd}>
        {ready ? <State tone={u.nameConfirmed ? 'done' : 'live'}>{u.nameConfirmed ? x.state.confirmed : x.state.ready}</State> : <State tone={paused ? 'progress' : 'hold'}>{paused ? x.state.paused : u.status === 'REJECTED' ? x.state.refused : x.state.archived}</State>}
        {menu.length > 0 ? <CardMenu label={say(x.more, { name: u.vpa })} items={menu} /> : null}
      </span>
      <p className={d.note} data-warn={ready ? undefined : ''}>
        {note}
      </p>
    </li>
  );
}

/** The limits as typed: rupees, or empty for none of its own. */
function limitsProblem(perPayment: string, daily: string): 'range' | 'below' | null {
  const per = perPayment === '' ? Number(UPI_MAX) : Number.parseFloat(perPayment);
  if (!(per >= 1) || per > Number(UPI_MAX)) return 'range';
  if (daily !== '' && Number.parseFloat(daily) < per) return 'below';
  return null;
}

function AddUpiSheet({ open, onClose, holderName, first }: { open: boolean; onClose: () => void; holderName: string; first: boolean }) {
  const lang = useLang();
  const x = UPI_WORDS[lang];
  const key = BANK_WORDS[lang].upi.add;
  const [vpa, setVpa] = useState('');
  const [perPayment, setPerPayment] = useState('');
  const [daily, setDaily] = useState('');
  const clean = vpa.trim().toLowerCase();
  const shapeOk = VPA.test(clean) && !clean.endsWith('.npci');
  const problem = limitsProblem(perPayment, daily);
  const guarded = useGuarded((intent) => addUpiIdAction({ vpa: clean, perPaymentLimit: perPayment || null, dailyLimit: daily || null }, intent));
  const { reset } = guarded;
  useEffect(() => {
    if (!open) return;
    setVpa('');
    setPerPayment('');
    setDaily('');
    reset();
  }, [open, reset]);
  const summary = say(x.summary, { vpa: clean });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      locked={guarded.busy}
      eyebrow="UPI ID"
      title={guarded.done ? x.added : x.title}
      description={guarded.done ? undefined : first ? x.first : x.another}
      footer={
        guarded.done || guarded.confirmWith || guarded.needsFactor ? undefined : (
          <>
            <button type="button" className={shell.secondaryAction} onClick={onClose} disabled={guarded.busy}>
              {x.cancel}
            </button>
            <button type="button" className={shell.action} disabled={guarded.busy || !shapeOk || problem !== null} onClick={() => void guarded.run()}>
              {key}
            </button>
          </>
        )
      }
    >
      {guarded.done ? (
        <div className={add.done}>
          <p className={add.doneText}>{say(x.ready, { vpa: clean, first: FIRST_DEALS })}</p>
          <div className={add.doneActions}>
            <button type="button" className={shell.action} onClick={onClose}>
              {x.done}
            </button>
          </div>
        </div>
      ) : guarded.confirmWith ? (
        <ConfirmPanel embedded factors={guarded.confirmWith.factors} purpose={guarded.confirmWith.purpose} summary={summary} onCancel={onClose} onVerified={async () => guarded.retry()} />
      ) : guarded.needsFactor ? (
        <SecondFactorNeeded summary={summary} onCancel={onClose} />
      ) : (
        <div className={add.form}>
          <Field
            label="UPI ID"
            mono
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="email"
            placeholder="name@okhdfcbank"
            maxLength={120}
            value={vpa}
            onChange={(e) => setVpa(e.target.value.replace(/\s+/g, ''))}
            valid={shapeOk}
            error={vpa !== '' && !shapeOk ? (clean.endsWith('.npci') ? x.made : x.shape) : null}
            hint={x.hint}
          />
          <p className={add.told}>
            {x.check[0]}
            <strong>{holderName}</strong>
            {x.check[1]}
          </p>
          <div className={add.pair}>
            <Field label={x.per} adornment="₹" placeholder="1,00,000" {...amountField('INR', perPayment, setPerPayment)} hint={x.perHint} />
            <Field label={x.day} adornment="₹" {...amountField('INR', daily, setDaily)} error={(daily !== '' || perPayment !== '') && problem ? x[problem] : null} hint={x.dayHint} />
          </div>
        </div>
      )}
      {guarded.error ? (
        <p className={shell.error} role="alert">
          {guarded.error}
        </p>
      ) : null}
    </Sheet>
  );
}

function LimitsSheet({ upi, onClose }: { upi: ClientUpiId | null; onClose: () => void }) {
  const x = UPI_WORDS[useLang()];
  const [perPayment, setPerPayment] = useState('');
  const [daily, setDaily] = useState('');
  const problem = limitsProblem(perPayment, daily);
  const guarded = useGuarded((intent) => updateUpiIdAction({ upiId: upi!.id, perPaymentLimit: perPayment || null, dailyLimit: daily || null }, intent));
  const { reset } = guarded;
  useEffect(() => {
    if (!upi) return;
    setPerPayment(upi.perPaymentLimit === UPI_MAX ? '' : upi.perPaymentLimit);
    setDaily(upi.dailyLimit ?? '');
    reset();
  }, [upi, reset]);
  const summary = say(x.limitsSummary, { vpa: upi?.vpa ?? '' });

  return (
    <Sheet
      open={upi !== null}
      onClose={onClose}
      locked={guarded.busy}
      variant="dialog"
      title={say(x.limitsOf, { vpa: upi?.vpa ?? '' })}
      description={x.limitsAbout}
      footer={
        guarded.confirmWith || guarded.needsFactor ? undefined : (
          <>
            <button type="button" className={shell.secondaryAction} onClick={onClose} disabled={guarded.busy}>
              {x.cancel}
            </button>
            <button
              type="button"
              className={shell.action}
              disabled={guarded.busy || problem !== null}
              onClick={async () => {
                if (await guarded.run()) onClose();
              }}
            >
              {x.save}
            </button>
          </>
        )
      }
    >
      {guarded.confirmWith ? (
        <ConfirmPanel
          embedded
          factors={guarded.confirmWith.factors}
          purpose={guarded.confirmWith.purpose}
          summary={summary}
          onCancel={onClose}
          onVerified={async () => {
            const problemAfter = await guarded.retry();
            if (!problemAfter) onClose();
            return problemAfter;
          }}
        />
      ) : guarded.needsFactor ? (
        <SecondFactorNeeded summary={summary} onCancel={onClose} />
      ) : (
        <div className={add.form}>
          <Field label={x.per} adornment="₹" placeholder="1,00,000" {...amountField('INR', perPayment, setPerPayment)} />
          <Field label={x.day} adornment="₹" {...amountField('INR', daily, setDaily)} error={problem ? x[problem] : null} />
        </div>
      )}
      {guarded.error ? (
        <p className={shell.error} role="alert">
          {guarded.error}
        </p>
      ) : null}
    </Sheet>
  );
}
