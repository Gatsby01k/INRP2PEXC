'use client';

import { useRef, useState } from 'react';
import { ConfirmPanel } from '../../../components/Confirm.tsx';
import { type ConfirmFactor, confirmFactorsOf } from '../../../components/confirm-factors.ts';
import { CodeField } from '../../../components/door/CodeField.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import w from '../../../components/window/window.module.css';
import { SECURE_WORDS } from '../../../content/window/secure.ts';
import { say } from '../../../i18n/lang.ts';
import { Key } from '../_window/Key.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { Field } from './Field.tsx';
import { Part } from './SecureAccount.tsx';
import { SuccessMark } from './SuccessMark.tsx';
import s from './secure.module.css';

type Answer = { ok: boolean; status: number; json: Record<string, unknown> | null } | null;

async function post(path: string, body: unknown): Promise<Answer> {
  try {
    const res = await fetch(`/api/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return null;
  }
}

const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

type Stage = 'address' | 'confirm' | 'code' | 'added' | 'joined';

/**
 * Adding an email to an account Telegram opened (ADR 0026): the address, a code to it, done. The email then signs in
 * with a code too, and confirms what a Telegram session alone must not. Adding it may first ask for a code from the bot
 * (a change of how they sign in). If the address already has an account this still-empty Telegram account can join,
 * the server joins them and this session ends: the person signs in again, to the account they already had.
 */
export function AddEmail({ onDone, intro = true, next }: { onDone: () => void; /** False inside a sheet that already says what this is. */ intro?: boolean; /** Where they were going, kept for the sign-in that follows two accounts becoming one. */ next?: string }) {
  const { email: x, me, tooMany } = SECURE_WORDS[useLang()];
  const [stage, setStage] = useState<Stage>('address');
  const [email, setEmail] = useState('');
  const [to, setTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [confirmWith, setConfirmWith] = useState<ConfirmFactor[] | null>(null);
  const field = useRef<HTMLInputElement>(null);

  /** Sends the code. Returns what to say when it did not go (the confirmation panel shows it), or null. */
  const send = async (): Promise<string | null> => {
    setBusy(true);
    setError(null);
    setFieldError(null);
    const res = await post('/account-email/send', { email: email.trim() });
    setBusy(false);
    if (res?.ok) {
      // The address as the person typed it: it is their own, on their own screen.
      setTo(email.trim().toLowerCase());
      setCode('');
      setConfirmWith(null);
      setStage('code');
      return null;
    }
    const factors = confirmFactorsOf(res?.json ?? undefined);
    if (res?.json?.code === 'STEP_UP_REQUIRED' && factors && factors.length > 0) {
      setConfirmWith(factors);
      setStage('confirm');
      return null;
    }
    const message = res?.json?.code === 'INVALID_EMAIL' ? x.full : res?.status === 429 ? tooMany : res?.json?.code === 'EMAIL_ALREADY_SET' ? x.already : x.unsent;
    if (res?.json?.code === 'INVALID_EMAIL') setFieldError(message);
    else setError(message);
    if (stage === 'confirm') setStage('address');
    return message;
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    const res = await post('/account-email/verify', { code });
    setBusy(false);
    if (res?.ok && res.json?.merged === true) {
      setStage('joined');
      return;
    }
    if (res?.ok) {
      setStage('added');
      return;
    }
    if (res?.json?.code === 'EMAIL_HAS_ACCOUNT') {
      setError(x.taken);
      setStage('address');
      return;
    }
    setError(res?.status === 429 ? tooMany : x.code.wrong);
    field.current?.select();
  };

  if (stage === 'confirm' && confirmWith) {
    return (
      <div className={s.flow}>
        <Part title={me}>{x.first}</Part>
        <ConfirmPanel embedded factors={confirmWith} purpose="SECURITY" summary={`Add ${email.trim()}`} onVerified={send} />
      </div>
    );
  }

  if (stage === 'added' || stage === 'joined') {
    const done = stage === 'joined' ? x.joined : x.added;
    return (
      <div className={`${s.flow} ${s.done}`}>
        <SuccessMark />
        <Part title={done.title}>{say(done.body, { to })}</Part>
        {stage === 'joined' ? (
          <a className={w.key} data-tone="black" href={next ? `/sign-in?${new URLSearchParams({ next }).toString()}` : '/sign-in'}>
            {done.key}
          </a>
        ) : (
          <Key tone="black" onClick={onDone}>
            {done.key}
          </Key>
        )}
      </div>
    );
  }

  if (stage === 'code') {
    return (
      <form
        className={s.flow}
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) void verify();
        }}
      >
        <Part title={x.code.title}>{say(x.code.body, { to })}</Part>
        <CodeField label={x.code.label} value={code} onChange={setCode} invalid={Boolean(error)} inputRef={field} autoFocus />
        {error ? <Trouble>{error}</Trouble> : null}
        <Key type="submit" tone="black" disabled={code.length !== 6} busy={busy}>
          {x.code.key}
        </Key>
        <div className={s.ways}>
          <button type="button" className={w.text} disabled={busy} onClick={() => void send()}>
            {x.code.again}
          </button>
          <button
            type="button"
            className={w.text}
            disabled={busy}
            onClick={() => {
              setError(null);
              setStage('address');
            }}
          >
            {x.code.other}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      className={s.flow}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!looksLikeEmail(email)) {
          setFieldError(x.full);
          return;
        }
        void send();
      }}
    >
      {intro ? <Part title={x.title}>{x.body}</Part> : null}
      <Field
        label={x.label}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="name@example.com"
        value={email}
        error={fieldError}
        onChange={(e) => {
          setEmail(e.target.value);
          setFieldError(null);
        }}
      />
      {error ? <Trouble>{error}</Trouble> : null}
      <Key type="submit" tone="black" busy={busy}>
        {x.key}
      </Key>
    </form>
  );
}
