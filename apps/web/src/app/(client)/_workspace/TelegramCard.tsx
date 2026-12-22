'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TelegramView } from '@inrp2p/clients';
import { ConfirmDialog, ConfirmPanel, SecondFactorNeeded } from '../../../components/Confirm.tsx';
import type { ConfirmFactor, ConfirmPurpose } from '../../../components/confirm-factors.ts';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { useCommand } from '../../../components/useCommand.tsx';
import w from '../../../components/window/window.module.css';
import { SECURE_WORDS } from '../../../content/window/secure.ts';
import { say } from '../../../i18n/lang.ts';
import { enableTelegramAlertsAction, revokeTelegramLinkAction } from '../../../server/actions/telegram.ts';
import { Key } from '../_window/Key.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { ChannelSlip } from './ChannelSlip.tsx';
import { Switch } from './Field.tsx';
import { type TelegramStep, disconnectTelegram, startTelegramLink, telegramLinkProblem } from './telegram-link.ts';
import t from './telegram.module.css';

/**
 * The person's Telegram (ADR 0026), on one slip: connected once from here, it signs them in with one tap, receives the
 * codes that confirm their changes, and — for a member of a client — their deal alerts. Connecting goes to Telegram and
 * back; disconnecting stops all three. Either may first ask for a confirmation by another factor, shown over the page.
 */
export function TelegramCard({
  view,
  returnTo,
  outcome,
  title = 'Telegram',
  onlyWayIn = false,
}: {
  view: TelegramView;
  /** The page Telegram sends the person back to. */
  returnTo: string;
  /** What the way back said: `?telegram=linked`, or `?telegram=failed&error=…`. */
  outcome?: { readonly state: 'linked' | 'failed'; readonly error: string | null } | undefined;
  title?: string;
  /** Telegram opened this account and no email was added: it is the only way in, so it is not offered to disconnect. */
  onlyWayIn?: boolean;
}) {
  const x = SECURE_WORDS[useLang()].telegram;
  const router = useRouter();
  const alerts = useCommand();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(outcome?.state === 'failed' ? telegramLinkProblem(outcome.error) : null);
  const [confirm, setConfirm] = useState<{ factors: ConfirmFactor[]; purpose: ConfirmPurpose; then: () => Promise<TelegramStep> } | null>(null);
  const [needsFactor, setNeedsFactor] = useState(false);
  const linked = view.login !== null;
  const alertsOn = view.alerts?.status === 'ACTIVE';
  const trouble = problem ? (x.problems[problem] ?? problem) : alerts.error;

  // The way back from Telegram leaves its word in the address; once read, the address is put back as it was.
  useEffect(() => {
    if (!outcome) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('telegram');
    url.searchParams.delete('error');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, [outcome]);

  const follow = async (step: TelegramStep, then: () => Promise<TelegramStep>): Promise<string | null> => {
    if (step.kind === 'REDIRECT') {
      window.location.assign(step.url);
      return null;
    }
    if (step.kind === 'DONE') {
      setConfirm(null);
      setBusy(false);
      router.refresh();
      return null;
    }
    setBusy(false);
    if (step.kind === 'CONFIRM') {
      setConfirm({ factors: step.factors, purpose: step.purpose, then });
      return null;
    }
    if (step.kind === 'NEEDS_FACTOR') {
      setNeedsFactor(true);
      return null;
    }
    setConfirm(null);
    setProblem(step.message);
    return x.problems[step.message] ?? step.message;
  };

  const act = async (then: () => Promise<TelegramStep>) => {
    setBusy(true);
    setProblem(null);
    await follow(await then(), then);
  };

  const connect = () => act(() => startTelegramLink(returnTo));
  const disconnect = () => act(() => disconnectTelegram(view.login!.accountId));

  const who = view.login?.username ? `@${view.login.username}` : null;
  const spoken = (lines: readonly [named: string, nameless: string]) => (who ? say(lines[0], { who }) : lines[1]);
  const summary = linked ? `Disconnect ${who ?? 'your Telegram'}` : 'Connect your Telegram';

  return (
    <ChannelSlip id="telegram" titleId="telegram-title" title={title} on={linked ? x.on : null} about={linked ? spoken(onlyWayIn ? x.onlyWayIn : x.linked) : x.off}>
      {linked && view.alerts ? (
        <div className={t.row}>
          <p>
            <b>{x.deals.title}</b>
            {x.deals.body}
          </p>
          <Switch
            checked={alertsOn}
            label={x.deals.label}
            disabled={alerts.busy}
            onChange={(next) =>
              void (next ? alerts.run('Turn on Telegram alerts', (key) => enableTelegramAlertsAction(key)) : alerts.run('Turn off Telegram alerts', (key) => revokeTelegramLinkAction(key)))
            }
          />
        </div>
      ) : null}
      {trouble ? <Trouble>{trouble}</Trouble> : null}
      {linked ? (
        onlyWayIn ? null : (
          <button type="button" className={`${w.text} ${t.leave}`} disabled={busy} onClick={() => void disconnect()}>
            {x.disconnect}
          </button>
        )
      ) : (
        <Key tone="black" size="md" busy={busy} onClick={() => void connect()}>
          {x.connect}
        </Key>
      )}
      {alerts.dialog}
      {confirm ? (
        <ConfirmDialog open onCancel={() => setConfirm(null)}>
          <ConfirmPanel
            factors={confirm.factors}
            purpose={confirm.purpose}
            summary={summary}
            onCancel={() => setConfirm(null)}
            onVerified={async () => {
              const then = confirm.then;
              return follow(await then(), then);
            }}
          />
        </ConfirmDialog>
      ) : null}
      {needsFactor ? (
        <ConfirmDialog open onCancel={() => setNeedsFactor(false)}>
          <SecondFactorNeeded summary={summary} onCancel={() => setNeedsFactor(false)} />
        </ConfirmDialog>
      ) : null}
    </ChannelSlip>
  );
}
