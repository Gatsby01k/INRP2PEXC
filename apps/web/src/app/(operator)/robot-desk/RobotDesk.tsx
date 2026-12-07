'use client';

import { useState } from 'react';
import type { RobotAnswers, RobotOutreach } from '@inrp2p/db';
import type { RobotIntel } from '@inrp2p/robot';
import { Button } from '@inrp2p/ui';
import { type MindCheck, answerRobotCaseAction, checkRobotMindAction, closeRobotCaseAction, pointTelegramWebhookAction, setRobotPolicyAction } from '../../../server/actions/robot-desk.ts';
import type { TelegramWebhookState } from '../../../server/telegram-webhook.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { DataTable } from '../_desk/DataTable.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { Checkbox, TextArea, TextField } from '../_desk/fields.tsx';
import { Chip, Empty, Notice, Section, SwitchCard } from '../_desk/ui.tsx';
import d from '../_desk/desk.module.css';

type Policy = RobotIntel['policy'];

const OUTREACH: Record<RobotOutreach, { label: string; consequence: string }> = {
  OFF: { label: 'Off', consequence: 'Bhai decides nothing and sends nothing outside the app. It still answers questions and shows people their next step in the app.' },
  DRY_RUN: { label: 'Dry run', consequence: 'Bhai decides exactly as it would and records every message under Activity — and sends none of them.' },
  ON: { label: 'On', consequence: 'Bhai writes to people stuck on their way in: at most one message a person a day, never at night, only with their consent, inbox plus one channel.' },
};

/**
 * What the robot may do on its own (ADR 0034 §2.1) — the owner's switch, with step-up and a reason — and the playbooks
 * it runs, each of which can be switched off on its own.
 */
export function RobotControls({ policy, canSet, aiConfigured, playbooks }: { policy: Policy; canSet: boolean; aiConfigured: boolean; playbooks: readonly { key: string; label: string }[] }) {
  const cmd = useCommand();
  const [from, setFrom] = useState(String(policy.quietFrom));
  const [to, setTo] = useState(String(policy.quietTo));
  const [limit, setLimit] = useState(String(policy.aiDailyLimit));
  const [off, setOff] = useState<readonly string[]>(policy.playbooksOff);
  const hour = (v: string) => (/^\d{1,2}$/.test(v) && Number.parseInt(v, 10) <= 23 ? Number.parseInt(v, 10) : null);
  const save = (label: string, change: Record<string, unknown>) => async (reason: string) =>
    (await cmd.run(label, (k) => setRobotPolicyAction({ expectedPolicyId: policy.id, reason, ...change }, k))).ok;
  const changed = hour(from) !== policy.quietFrom || hour(to) !== policy.quietTo || limit !== String(policy.aiDailyLimit) || off.join() !== [...policy.playbooksOff].join();
  const valid = hour(from) !== null && hour(to) !== null && /^\d{1,5}$/.test(limit);
  // One real call to the model from this deployment: whether it answers, and when it does not, the API's own reason.
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<MindCheck | { ok: false; model: null; code: string; detail: string } | null>(null);
  const runCheck = async () => {
    setChecking(true);
    const out = await checkRobotMindAction().catch(() => null);
    setChecking(false);
    setCheck(out?.ok ? out.result : { ok: false, model: null, code: out ? out.code : 'UNREACHABLE', detail: out ? out.message : 'This did not reach the server — reload the page and try again.' });
  };

  const quiet = policy.quietFrom === policy.quietTo ? 'at any hour' : `never between ${String(policy.quietFrom).padStart(2, '0')}:00 and ${String(policy.quietTo).padStart(2, '0')}:00 IST`;

  return (
    <>
      {cmd.dialog}
      <div className={d.switchGrid}>
        <SwitchCard
          icon="send"
          title="Writing to people"
          about={`Bhai messages people who are stuck on their way in: one message a person a day at most, ${quiet}, only with their consent.`}
          on={policy.outreach === 'ON'}
          stateWord={OUTREACH[policy.outreach].label}
          tone={policy.outreach === 'ON' ? 'good' : policy.outreach === 'DRY_RUN' ? 'warn' : 'quiet'}
        >
          {policy.outreach === 'DRY_RUN' ? (
            <Notice tone="warning" icon="clock">
              Dry run: he decides exactly as he would and writes it down under Activity — and sends nothing.
            </Notice>
          ) : null}
          {canSet ? (
            <div className={d.actions}>
              {(['ON', 'DRY_RUN', 'OFF'] as const).filter((o) => o !== policy.outreach).map((o) => (
                <GuardedAction
                  key={o}
                  label={o === 'ON' ? 'Switch outreach on' : o === 'DRY_RUN' ? 'Back to a dry run' : 'Switch outreach off'}
                  tone={o === 'ON' ? 'neutral' : 'danger'}
                  trigger={o === 'ON' ? 'primary' : 'secondary'}
                  stepUp
                  reasonLabel="Reason"
                  minReason={10}
                  consequence={OUTREACH[o].consequence}
                  busy={cmd.busy}
                  onConfirm={save(`Bhai's outreach ${OUTREACH[o].label}`, { outreach: o })}
                />
              ))}
            </div>
          ) : null}
        </SwitchCard>

        <SwitchCard
          icon="bhai"
          title="Answering questions"
          about="What a rule knows, Bhai answers himself. What no rule knows goes to a person — or first to a model, which is given only that person’s own facts."
          on={policy.answers === 'AI'}
          stateWord={policy.answers === 'AI' ? 'Rules, then a model' : 'Rules, then a person'}
          tone={policy.answers === 'AI' ? (aiConfigured ? 'good' : 'warn') : 'quiet'}
          {...(policy.answers === 'AI' && !aiConfigured ? { note: 'No model is configured yet: until it is, those questions still reach a person.' } : {})}
        >
          {canSet ? (
            <div className={d.actions}>
              <GuardedAction
                label={policy.answers === 'AI' ? 'Answer with rules only' : 'Let a model answer too'}
                trigger={policy.answers === 'AI' ? 'secondary' : 'primary'}
                stepUp
                reasonLabel="Reason"
                minReason={10}
                consequence={policy.answers === 'AI'
                  ? 'Questions no rule knows go straight to a person.'
                  : `Questions no rule knows go to the model, with only that person’s facts in words; an answer with a figure it was not given goes to a person instead.${aiConfigured ? '' : ' No model is configured yet: set ANTHROPIC_API_KEY on the web app.'}`}
                busy={cmd.busy}
                onConfirm={save('Bhai\'s answers', { answers: (policy.answers === 'AI' ? 'RULES' : 'AI') satisfies RobotAnswers })}
              />
              {/* Whoever switched answers to a model sees in one press whether it answers from this deployment (ADR 0041). */}
              <Button intent="secondary" size="sm" disabled={checking} onClick={() => void runCheck()}>
                {checking ? 'Asking the model…' : 'Check the model'}
              </Button>
            </div>
          ) : null}
          {canSet ? (
            check ? (
              <p className={d.muted} role="status" data-testid="mind-check">
                {check.ok
                  ? `${check.model} answered in ${(check.ms / 1000).toFixed(1)} s${check.heard ? ` and heard a buyer’s Hinglish as “${check.heard}”.` : ', but did not recognise the test line.'}`
                  : `The model did not answer${check.model ? ` (${check.model})` : ''}: ${check.code} — ${check.detail}`}
              </p>
            ) : (
              <p className={d.muted}>The check is one real call from this deployment, with a made-up line and nobody’s data.</p>
            )
          ) : null}
        </SwitchCard>
      </div>

      {canSet ? (
        <Section icon="control" title="Hours, limit and playbooks" hint="When he keeps quiet, how many answers a model may give in a day, and which situations he writes about. He uses these from his next round.">
          <div className={d.settings}>
            <TextField label="Quiet from" aside="IST hour, 0–23" value={from} onChange={setFrom} mono />
            <TextField label="Quiet to" aside="IST hour, 0–23" value={to} onChange={setTo} mono />
            <TextField label="Model answers a day" aside="at most" value={limit} onChange={setLimit} mono />
          </div>
          <fieldset className={d.checkGrid}>
            <legend className={d.eyebrowLine}>He writes when…</legend>
            {playbooks.map((p) => (
              <Checkbox key={p.key} label={p.label} checked={!off.includes(p.key)} onChange={(on) => setOff(on ? off.filter((k) => k !== p.key) : [...off, p.key])} />
            ))}
          </fieldset>
          <div className={d.settingsFoot}>
            <GuardedAction
              label="Save hours, limit and playbooks"
              stepUp
              reasonLabel="Reason"
              minReason={10}
              disabled={!changed || !valid}
              disabledReason={!valid ? 'Hours are 0 to 23; the limit a whole number.' : !changed ? 'Nothing changed.' : null}
              consequence="Bhai uses these from its next round."
              busy={cmd.busy}
              onConfirm={save('Bhai\'s settings', { quietFrom: hour(from), quietTo: hour(to), aiDailyLimit: Number.parseInt(limit, 10), playbooksOff: [...off] })}
            />
          </div>
        </Section>
      ) : null}
    </>
  );
}

/**
 * Whether Telegram can reach the bot (ADR 0041) and whether it is set up as this release expects (ADR 0042). Said only
 * when it is not: its updates go somewhere else — an address that now redirects, usually, and Telegram's own words say
 * what it met there — or its buttons' presses and its menu are not set yet. The owner sets the bot up with one press;
 * everything the bot was sent meanwhile is then delivered.
 */
export function TelegramReach({ state, canSet }: { state: TelegramWebhookState; canSet: boolean }) {
  const cmd = useCommand();
  if (state.kind === 'NONE' || state.kind === 'OK') return null;
  if (state.kind === 'UNKNOWN') {
    return (
      <Notice tone="brand" icon="dot">
        <strong>Telegram did not say where the bot’s messages go.</strong> {state.detail}
      </Notice>
    );
  }
  const deaf = state.kind === 'ELSEWHERE';
  return (
    <Notice tone={deaf ? 'warning' : 'brand'} icon={deaf ? 'flag' : 'dot'}>
      {cmd.dialog}
      <div className={d.stackTight} data-testid="telegram-reach">
        {deaf ? (
          <span>
            <strong>Telegram cannot reach Bhai.</strong> The bot’s messages are sent to <code>{state.url ?? 'nowhere'}</code>, not to <code>{state.expected}</code>
            {state.lastError ? <> — Telegram says: “{state.lastError}”</> : null}.{state.pending > 0 ? ` ${state.pending} ${state.pending === 1 ? 'message waits' : 'messages wait'} undelivered.` : ''} Nobody who writes to the bot gets an answer, and no new chat can be linked.
          </span>
        ) : (
          <span>
            <strong>Bhai’s Telegram needs its new setup.</strong> {state.pressesReach ? '' : 'Presses of the bot’s buttons — “Not today”, “Refresh” — do not reach it yet. '}
            {state.inlineReaches ? '' : 'Its game cannot be offered in other chats yet. '}
            {state.menuSet ? '' : 'Its menu, name and description are not the ones this release brings. '}One press sets it all.
          </span>
        )}
        {canSet ? (
          <div className={d.row}>
            <GuardedAction
              label="Set up the bot"
              stepUp
              reasonLabel="Reason"
              minReason={10}
              consequence={`Messages and button presses are registered at ${state.expected}, with this deployment’s own secret, and the bot is shown as “INRP2P · Bhai” with its menu: /rate, /status, /help, /human, /quiet, /stop. What Telegram is holding is delivered at once.`}
              busy={cmd.busy}
              onConfirm={async (reason) => (await cmd.run('Bot set up', (k) => pointTelegramWebhookAction({ reason }, k))).ok}
            />
          </div>
        ) : null}
      </div>
    </Notice>
  );
}

/** One question the robot passed on: what was asked, what the robot knew then, and the answer that goes back. */
export function RobotCases({ cases, canAnswer }: { cases: RobotIntel['openCases']; canAnswer: boolean }) {
  return (
    <div className={d.stack}>
      {cases.map((c) => (
        <RobotCase key={c.ref} c={c} canAnswer={canAnswer} />
      ))}
    </div>
  );
}

function RobotCase({ c, canAnswer }: { c: RobotIntel['openCases'][number]; canAnswer: boolean }) {
  const cmd = useCommand();
  const [answer, setAnswer] = useState('');
  const [done, setDone] = useState<string | null>(null);
  if (done) return <p className={d.muted}>{c.ref} — {done}</p>;
  return (
    <article className={d.ask} data-testid={`robot-case-${c.ref}`}>
      {cmd.dialog}
      <div className={d.row}>
        <strong>{c.who}</strong>
        <Chip tone="neutral">{c.channel === 'TELEGRAM' ? 'Telegram' : 'In the app'}</Chip>
        <span className={d.muted}>{c.ref} · {new Date(c.updatedAt).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} IST</span>
      </div>
      <p className={d.askWords}>{c.question}</p>
      {c.context ? (
        <details>
          <summary className={d.muted}>What the robot knew</summary>
          <p className={d.muted} style={{ whiteSpace: 'pre-line', margin: '6px 0 0' }}>{c.context}</p>
        </details>
      ) : null}
      {canAnswer ? (
        <>
          <TextArea label="Answer" value={answer} onChange={setAnswer} rows={3} hint="It reaches them where they asked — their Telegram or the app — in your words." />
          <div className={d.row}>
            <GuardedAction
              label="Send the answer"
              disabled={answer.trim().length < 2}
              disabledReason={answer.trim().length < 2 ? 'Write the answer first.' : null}
              consequence="The person gets it now; the question closes."
              busy={cmd.busy}
              onConfirm={async () => {
                const ok = (await cmd.run('Answer sent', (k) => answerRobotCaseAction({ caseRef: c.ref, answer: answer.trim() }, k))).ok;
                if (ok) setDone('answered');
                return ok;
              }}
            />
            <GuardedAction
              label="Close without an answer"
              tone="danger"
              reasonLabel="Why"
              minReason={3}
              consequence="Nothing is sent; the question closes with your reason."
              busy={cmd.busy}
              onConfirm={async (reason) => {
                const ok = (await cmd.run('Question closed', (k) => closeRobotCaseAction({ caseRef: c.ref, reason }, k))).ok;
                if (ok) setDone('closed');
                return ok;
              }}
            />
          </div>
        </>
      ) : null}
    </article>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function RobotFunnel({ steps }: { steps: RobotIntel['funnel'] }) {
  return (
    <DataTable
      caption="Who is stuck where"
      rowKey={(r) => r.key}
      rows={steps}
      rail={(r) => (r.people > 0 && (r.oldestHours ?? 0) >= 24 ? 'action' : null)}
      dim={(r) => r.people === 0}
      columns={[
        { key: 'step', header: 'Where', render: (r) => r.label },
        { key: 'n', header: 'People', align: 'right', render: (r) => r.people },
        { key: 'oldest', header: 'Longest there', align: 'right', render: (r) => (r.people === 0 || r.oldestHours === null ? '—' : r.oldestHours < 48 ? `${r.oldestHours} h` : `${Math.round(r.oldestHours / 24)} days`) },
      ]}
    />
  );
}

export function RobotPlaybooks({ rows }: { rows: RobotIntel['playbooks'] }) {
  return (
    <DataTable
      caption="What it sent in 30 days, and what came of it"
      rowKey={(r) => r.key}
      rows={rows}
      empty={<Empty icon="send" title="Nothing sent yet" body="When Bhai writes to someone — or, on a dry run, would have — it is counted here." />}
      columns={[
        { key: 'p', header: 'Playbook', render: (r) => r.label },
        { key: 'sent', header: 'Sent', align: 'right', render: (r) => r.sent },
        { key: 'dry', header: 'Dry run', align: 'right', render: (r) => r.dryRun },
        { key: 'acted', header: 'Then acted', align: 'right', render: (r) => r.acted },
        { key: 'rate', header: 'Rate', align: 'right', render: (r) => (r.sent + r.dryRun === 0 ? '—' : `${Math.round((100 * r.acted) / (r.sent + r.dryRun))}%`) },
        { key: 'failed', header: 'Not delivered', align: 'right', render: (r) => r.failed || '—' },
      ]}
    />
  );
}

export function RobotActivity({ rows }: { rows: RobotIntel['recent'] }) {
  return (
    <DataTable
      caption="Activity"
      rowKey={(r) => `${r.at}-${r.playbook}-${r.who}`}
      rows={rows}
      empty={<Empty icon="document" title="Nothing decided yet" body="Each thing Bhai decides to say shows up here, newest first." />}
      dim={(r) => r.mode === 'DRY_RUN'}
      columns={[
        { key: 'at', header: 'When (IST)', render: (r) => when(r.at) },
        { key: 'who', header: 'To', render: (r) => r.who },
        { key: 'what', header: 'What', wrap: true, render: (r) => r.title },
        { key: 'how', header: 'How', render: (r) => (r.mode === 'DRY_RUN' ? `would: ${r.channel?.toLowerCase() ?? 'inbox'}` : `${r.channel?.toLowerCase() ?? 'inbox'} · ${r.delivery.toLowerCase()}`) },
        { key: 'acted', header: '', render: (r) => (r.acted ? <Chip tone="success">acted</Chip> : null) },
      ]}
    />
  );
}
