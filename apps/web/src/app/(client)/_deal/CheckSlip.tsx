'use client';

import { type ReactNode, useId, useState } from 'react';
import type { P2pDisputeReason } from '@inrp2p/settlement';
import { useCommand } from '../../../components/useCommand.tsx';
import { Slip } from '../../../components/window/Slip.tsx';
import { Tear } from '../../../components/window/Tear.tsx';
import w from '../../../components/window/window.module.css';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { playSound } from '../_assistant/sound.ts';
import { legAmount } from '../exchange/amounts.ts';
import { Rupees } from '../_window/Figure.tsx';
import { Key, Keys } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { CopyValue } from './Copy.tsx';
import { useDeal } from './deal.tsx';
import { filedOf, utrInFours } from './moment.ts';
import { Apart, BankSms, Head, TITLE_ID, Trouble } from './parts.tsx';
import { tell } from './print.ts';
import d from './deal.module.css';

/** The receipt the buyer sent with the payment: their own picture of it, and no more than that. */
function useReceipt(): string | null {
  const { f } = useDeal();
  const filed = filedOf(f);
  const sent = f.deal.chat.messages.findLast((m) => m.kind === 'RECEIPT' && m.paymentRef === filed?.ref && m.from !== 'YOU' && m.file !== null);
  return sent?.file ? `/api/deal-files/${sent.file.id}` : null;
}

/**
 * "Is it in your bank?" — the one question that lets the USDT go (ADR 0019). The slip says what the buyer says; the
 * person writes who their bank shows as the sender, because that is the check (ADR 0030); and then the slip is torn.
 *
 * Nothing here counts the money. The server holds the name against the buyer's own accounts, and only a match releases:
 * a name that is nearly right closes the slip again and says so.
 */
export function CheckSlip() {
  const { f, x } = useDeal();
  const [missing, setMissing] = useState(false);
  const release = useRelease();
  const receipt = useReceipt();
  const filed = filedOf(f);
  if (!filed) return null;
  return (
    <>
      <Slip data-feed="" aria-labelledby={TITLE_ID} {...(missing || !release.can ? { tone: 'hatch' as const } : { edge: 'none' as const })}>
        <Head>{x.check.title}</Head>
        <Rupees value={legAmount(filed.amount, 'INR')} />
        <Claimed name={missing ? null : release} />
        {missing ? null : (
          <>
            <BankSms onSender={release.suggest} />
            <Verdict of={release.verdict} />
            <p className={d.rule}>
              <b>{x.check.look}</b> {x.check.rule}
              {receipt ? (
                <>
                  {' '}
                  <a href={receipt} target="_blank" rel="noreferrer noopener">
                    {x.check.picture}
                  </a>
                </>
              ) : null}
            </p>
            {f.deal.receiptLate ? <p className={d.late}>{say(x.check.late, { rail: filed.rail ?? 'UPI' })}</p> : null}
            <Apart />
            <Trouble>{release.error}</Trouble>
          </>
        )}
        {missing ? <NotHere onKeep={() => setMissing(false)} /> : null}
        {!release.can ? (
          <div className={w.hatch}>
            <b>{x.cannot}</b>
          </div>
        ) : null}
        {release.dialog}
      </Slip>
      {missing || !release.can ? null : (
        <Stub release={release}>
          <Key tone="paper" size="md" className={d.notYet} onClick={() => setMissing(true)} data-testid="not-in-bank">
            {x.check.not}
          </Key>
        </Stub>
      )}
    </>
  );
}

/** What the buyer says about the payment, and the one field that is the seller's to write. */
export function Claimed({ name }: { name: Release | null }) {
  const { f, x } = useDeal();
  const { lang } = useWindow();
  const id = useId();
  const filed = filedOf(f)!;
  return (
    <dl className={`${w.fields} ${d.claimed}`}>
      {name?.can ? (
        <div className={`${w.field} ${d.sender}`}>
          <dt>
            <label htmlFor={id}>
              <span aria-hidden="true">{x.check.from}</span>
              <span className="ix-visually-hidden">{x.check.fromLabel}</span>
            </label>
          </dt>
          <dd>
            <input id={id} value={name.name} onChange={(e) => name.setName(e.target.value)} placeholder={x.check.fromHint} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={140} enterKeyHint="done" />
          </dd>
        </div>
      ) : null}
      {filed.utr ? (
        <div className={w.field}>
          <dt>{x.check.utr}</dt>
          <dd>
            <CopyValue value={filed.utr} label={x.check.utr}>
              <span className={w.num}>{utrInFours(filed.utr)}</span>
            </CopyValue>
          </dd>
        </div>
      ) : null}
      <div className={w.field}>
        <dt>{filed.rail ? say(x.check.paid, { rail: filed.rail }) : x.check.paidAny}</dt>
        <dd className={w.num}>
          <time dateTime={filed.filedAt}>{clock(filed.filedAt, lang)}</time>
        </dd>
      </div>
      {f.deal.dueBy ? (
        <div className={w.field}>
          <dt>{x.check.answer}</dt>
          <dd className={w.num}>
            <time dateTime={f.deal.dueBy}>{clock(f.deal.dueBy, lang)}</time>
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

export function Verdict({ of }: { of: string | null }) {
  const { x } = useDeal();
  if (of !== 'PARTIAL' && of !== 'MISMATCH') return null;
  return (
    <p className={d.verdict} role="alert">
      {of === 'PARTIAL' ? x.check.close : x.check.wrong}
    </p>
  );
}

type Release = ReturnType<typeof useRelease>;

/** The release: who the bank shows, and the command that lets the USDT go. */
export function useRelease() {
  const { f, x, acts, canAct } = useDeal();
  const { run, busy, error, dialog } = useCommand();
  const [name, setName] = useState('');
  const filed = filedOf(f);
  const [answer, setAnswer] = useState<string | null>(null);
  const go = async (): Promise<boolean> => {
    if (!filed) return false;
    const out = await run(tell(f, x.check.tearNote), (key) => acts.confirm({ paymentRef: filed.ref, senderName: name.trim() }, key));
    if (out.ok) setAnswer(out.result.verdict);
    const free = out.ok && out.result.confirmed;
    robotCues.emit(free ? { kind: 'lock' } : { kind: 'problem' });
    if (free) playSound('success');
    return free;
  };
  return {
    can: canAct,
    name,
    setName: (value: string) => {
      setName(value);
      setAnswer(null);
    },
    /** Bhai read it in the bank's SMS: it fills an empty field, and never writes over what the person wrote. */
    suggest: (value: string) => setName((n) => (n.trim() ? n : value)),
    ready: name.trim().length >= 2,
    verdict: answer ?? filed?.verdict ?? null,
    go,
    busy,
    error,
    dialog,
  };
}

/** The pink end of the slip, torn off to release. */
export function Stub({ release, children }: { release: Release; children?: ReactNode }) {
  const { f, x } = useDeal();
  return (
    <Tear
      title={x.check.tear}
      note={tell(f, x.check.tearNote)}
      other={x.check.other}
      sure={tell(f, x.check.sure)}
      locked={release.ready ? null : x.check.locked}
      busy={release.busy}
      onRelease={release.go}
    >
      {children}
    </Tear>
  );
}

const REASONS: readonly P2pDisputeReason[] = ['NO_CREDIT', 'WRONG_AMOUNT', 'OTHER'];

/**
 * The money is not there. INRP2P is told what the bank shows instead, and decides from the bank; the stub is off the slip
 * while this is being said, so nothing can be let go by a slip of the hand.
 */
function NotHere({ onKeep }: { onKeep: () => void }) {
  const { f, x, acts } = useDeal();
  const cmd = useCommand();
  const [reason, setReason] = useState<P2pDisputeReason>('NO_CREDIT');
  const [note, setNote] = useState('');
  const id = useId();
  const ready = reason !== 'OTHER' || note.trim().length >= 3;
  const tellThem = async () => {
    const out = await cmd.run(x.not.go, (key) => acts.dispute({ reason, note: note.trim() || null }, key));
    if (!out.ok) robotCues.emit({ kind: 'problem' });
  };
  return (
    <div className={`${w.part} ${d.said}`}>
      <h3 id={`${id}t`}>{x.not.title}</h3>
      <div className={d.chips} role="radiogroup" aria-labelledby={`${id}t`}>
        {REASONS.map((r) => (
          <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}>
            {x.not.reasons[r]}
          </button>
        ))}
      </div>
      <label className={d.write}>
        <span>{x.not.note}</span>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={x.not.example[reason]} />
      </label>
      <p>{tell(f, x.not.line)}</p>
      <Trouble>{cmd.error}</Trouble>
      <Keys pair>
        <Key tone="paper" size="md" onClick={onKeep} disabled={cmd.busy}>
          {x.not.keep}
        </Key>
        <Key tone="black" size="md" onClick={() => void tellThem()} disabled={!ready} busy={cmd.busy} busyLabel={x.not.go} data-testid="tell-inrp2p">
          {x.not.go}
        </Key>
      </Keys>
      {cmd.dialog}
    </div>
  );
}
