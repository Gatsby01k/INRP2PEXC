'use client';

import { useState } from 'react';
import type { Protection } from '../../../server/client.ts';
import { ConfirmDialog, ConfirmPanel } from '../../../components/Confirm.tsx';
import type { ConfirmFactor } from '../../../components/confirm-factors.ts';
import { Trouble } from '../../../components/door/Trouble.tsx';
import w from '../../../components/window/window.module.css';
import { SECURE_WORDS } from '../../../content/window/secure.ts';
import { Key } from '../_window/Key.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { AddEmail } from './AddEmail.tsx';
import { Part, SecureAccount } from './SecureAccount.tsx';
import { startTelegramLink } from './telegram-link.ts';
import s from './secure.module.css';

/**
 * A second way to confirm (ADR 0026), for someone who has one way in and nothing else yet. Signed in with their email:
 * their Telegram — two taps, then its codes arrive as a notification — or an authenticator app. Signed up with Telegram:
 * their email, or an authenticator app. Any one, and a new bank account, a withdrawal or a team change is confirmed by it
 * from then on.
 */
export function SecondFactor({ protection, email, returnTo, onDone, embedded = false }: { protection: Protection; email: string; returnTo: string; onDone: () => void; embedded?: boolean }) {
  const x = SECURE_WORDS[useLang()];
  const [app, setApp] = useState(protection.email && protection.telegram !== 'OFFER');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmFactor[] | null>(null);

  const connect = async (): Promise<string | null> => {
    setBusy(true);
    setError(null);
    const step = await startTelegramLink(returnTo);
    if (step.kind === 'REDIRECT') {
      window.location.assign(step.url);
      return null;
    }
    setBusy(false);
    if (step.kind === 'CONFIRM') {
      setConfirm(step.factors);
      return null;
    }
    const message = step.kind === 'FAILED' ? (x.telegram.problems[step.message] ?? step.message) : x.factor.failed;
    setConfirm(null);
    setError(message);
    return message;
  };

  if (app) return <SecureAccount email={email} onDone={onDone} embedded={embedded} />;

  const instead = (
    <button type="button" className={`${w.text} ${s.back}`} onClick={() => setApp(true)}>
      {protection.email ? x.factor.instead : x.factor.insteadOfEmail}
    </button>
  );

  if (!protection.email) {
    return (
      <div className={s.flow}>
        <AddEmail onDone={onDone} />
        {instead}
      </div>
    );
  }

  return (
    <div className={s.flow}>
      <Part title={x.factor.title}>{x.factor.body}</Part>
      {error ? <Trouble>{error}</Trouble> : null}
      <Key tone="black" onClick={() => void connect()} busy={busy}>
        {x.factor.key}
      </Key>
      {instead}
      {confirm ? (
        <ConfirmDialog open onCancel={() => setConfirm(null)}>
          <ConfirmPanel factors={confirm} purpose="SECURITY" summary="Connect your Telegram" onCancel={() => setConfirm(null)} onVerified={connect} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
