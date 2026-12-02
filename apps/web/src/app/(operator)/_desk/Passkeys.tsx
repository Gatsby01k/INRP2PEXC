'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, OtpInput } from '@inrp2p/ui';
import { UnlockGlyph } from '../../../components/UnlockGlyph.tsx';
import {
  FRESH_MS, authCall, cancelled, creationOptions, credentialJson, devicePasskey, forgetDevice, passkeysSupported, rememberDevice, requestOptions,
  unlockWord,
} from '../../../components/passkey-client.ts';
import { announceCommand } from './events.ts';
import { Icon } from './icons.tsx';
import s from './passkeys.module.css';

interface Passkey {
  readonly id: string;
  readonly credentialId: string;
  readonly name: string;
  readonly synced: boolean;
  readonly createdAt: string;
  readonly lastUsedAt: string | null;
}
type Options = { readonly json: Record<string, unknown>; readonly at: number };
/** What waits for a fresh confirmation: adding this device, or removing one. */
type Waiting = { readonly kind: 'add' } | { readonly kind: 'remove'; readonly id: string; readonly name: string };

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return DAY.format(new Date(iso));
}

/**
 * The operator's passkeys (ADR 0044), from the account menu: every device that signs them in with Face ID, Touch ID or
 * Windows Hello, this one added in one touch, a lost one removed. Adding or removing needs the operator to have
 * confirmed in the last ten minutes — with a passkey they still have or the authenticator code, asked for right here.
 *
 * Mounted only while open: its code and styles load then, not with every page.
 */
export function PasskeySheet({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<{ passkeys: Passkey[]; max: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [code, setCode] = useState('');
  const [word, setWord] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  /** The credential id of the passkey this device holds itself, once the list confirms it is still one of them. */
  const [here, setHere] = useState<string | null>(null);
  const register = useRef<Options | null>(null);
  const [confirmOptions, setConfirmOptions] = useState<Options | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const restore = useRef<Element | null>(null);

  const load = useCallback(async () => {
    const res = await authCall('/passkey/list', undefined, 'GET');
    if (!res.ok || !res.json) {
      setError('Your passkeys could not be read just now. Close this and try again.');
      return;
    }
    const read = res.json as unknown as { passkeys: Passkey[]; max: number };
    // This device's own passkey, removed here or from another device: the device forgets it, and the sign-in page
    // stops offering Face ID first.
    const mine = devicePasskey();
    if (read.passkeys.length === 0 || (mine && !read.passkeys.some((p) => p.credentialId === mine))) forgetDevice();
    setHere(devicePasskey());
    setList(read);
  }, []);

  /** Asks for a registration challenge ahead of the press, so the press reaches the device while it is still the person's. */
  const prepareAdd = useCallback(async (): Promise<'READY' | 'CONFIRM' | 'FULL' | 'ERROR'> => {
    const res = await authCall('/passkey/register-options');
    if (res.ok && res.json) {
      register.current = { json: res.json, at: Date.now() };
      return 'READY';
    }
    register.current = null;
    if (res.json?.code === 'STEP_UP_REQUIRED') return 'CONFIRM';
    if (res.json?.code === 'TOO_MANY_PASSKEYS') return 'FULL';
    return 'ERROR';
  }, []);

  useEffect(() => {
    restore.current = document.activeElement;
    close.current?.focus();
    setWord(unlockWord());
    setSupported(passkeysSupported());
    void load();
    if (passkeysSupported()) void prepareAdd();
    return () => {
      if (restore.current instanceof HTMLElement) restore.current.focus();
    };
  }, [load, prepareAdd]);

  // A confirmation is asked for: a challenge for a passkey the operator already has, ahead of the press.
  const hasPasskeys = (list?.passkeys.length ?? 0) > 0;
  useEffect(() => {
    if (!waiting || !hasPasskeys || !passkeysSupported()) return;
    let live = true;
    void authCall('/passkey/confirm-options').then((res) => {
      if (live) setConfirmOptions(res.ok && res.json ? { json: res.json, at: Date.now() } : null);
    });
    return () => {
      live = false;
    };
  }, [waiting, hasPasskeys]);

  const add = async () => {
    setError(null);
    let options = register.current;
    if (!options || Date.now() - options.at > FRESH_MS) {
      setBusy('add');
      const ready = await prepareAdd();
      setBusy(null);
      if (ready === 'CONFIRM') return setWaiting({ kind: 'add' });
      if (ready === 'FULL') return setError(`You have ${list?.max ?? 10} passkeys already. Remove one you no longer use first.`);
      if (ready === 'ERROR') return setError('A passkey cannot be added just now. Try again in a minute.');
      options = register.current;
    }
    if (!options) return;
    setBusy('add');
    try {
      let credential: Credential | null;
      try {
        credential = await navigator.credentials.create({ publicKey: creationOptions(options.json) });
      } catch (e) {
        if (e instanceof DOMException && e.name === 'InvalidStateError') {
          rememberDevice();
          setError('This device already signs you in.');
        } else if (!cancelled(e)) setError('This device could not make a passkey just now.');
        return;
      } finally {
        // A challenge is answered once, whatever happened: the next press asks for a new one.
        register.current = null;
      }
      const res = await authCall('/passkey/register', { response: credentialJson(credential) });
      if (!res.ok) {
        setError(res.json?.code === 'PASSKEY_EXISTS' ? 'This device already signs you in.' : 'That passkey was not accepted. Try again.');
        return;
      }
      rememberDevice(credential);
      announceCommand({ ok: true, summary: word ? `${word} is on for this device` : 'Passkey added' });
      await load();
    } finally {
      setBusy(null);
      void prepareAdd();
    }
  };

  const remove = async (id: string, name: string) => {
    setError(null);
    setBusy(id);
    try {
      const res = await authCall('/passkey/remove', { id });
      if (res.json?.code === 'STEP_UP_REQUIRED') return setWaiting({ kind: 'remove', id, name });
      if (!res.ok && res.json?.code !== 'PASSKEY_NOT_FOUND') return setError('It could not be removed just now. Try again.');
      announceCommand({ ok: true, summary: `${name} removed` });
      await load();
    } finally {
      setBusy(null);
    }
  };

  /** Confirmed: what was waiting goes on. Adding needs one more press, so the device's own prompt follows a press. */
  const confirmed = async (w: Waiting) => {
    setWaiting(null);
    setCode('');
    setConfirmOptions(null);
    if (w.kind === 'remove') return remove(w.id, w.name);
    const ready = await prepareAdd();
    if (ready !== 'READY') setError('A passkey cannot be added just now. Try again in a minute.');
  };

  const confirmWithCode = async () => {
    if (!waiting) return;
    setBusy('confirm');
    setError(null);
    try {
      if (!(await authCall('/two-factor/verify-totp', { code })).ok) return setError('That code was not accepted. Try the current one.');
      await confirmed(waiting);
    } finally {
      setBusy(null);
    }
  };

  const confirmWithPasskey = async () => {
    if (!waiting || !confirmOptions) return;
    setBusy('confirm-passkey');
    setError(null);
    try {
      let credential: Credential | null;
      try {
        credential = await navigator.credentials.get({ publicKey: requestOptions(confirmOptions.json) });
      } catch (e) {
        if (!cancelled(e)) setError('That device has none of your passkeys. Enter the code instead.');
        return;
      }
      const res = await authCall('/passkey/confirm', { response: credentialJson(credential) });
      if (!res.ok) {
        setError('That passkey was not accepted. Enter the code instead.');
        setConfirmOptions(null);
        return;
      }
      await confirmed(waiting);
    } finally {
      setBusy(null);
    }
  };

  const now = Date.now();
  const title = 'Face ID and passkeys';
  const addLabel = word ? `Turn on ${word} here` : 'Add this device';

  return (
    <div className={s.scrim} onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="passkeys-title"
        className={s.sheet}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <div className={s.head}>
          <span className={s.headGlyph} aria-hidden="true">
            <UnlockGlyph size={22} />
          </span>
          <div className={s.headText}>
            <h2 id="passkeys-title" className={s.title}>
              {title}
            </h2>
            <p className={s.lead}>Sign in and confirm with your face or fingerprint — no codes. Your authenticator app stays the way back in.</p>
          </div>
          <button ref={close} type="button" className={s.close} onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className={s.body}>
          {list === null ? (
            <p className={s.quiet}>Reading your devices…</p>
          ) : list.passkeys.length === 0 ? (
            <p className={s.empty}>No device yet. Add this one, and next time the desk opens with one touch.</p>
          ) : (
            <ul className={s.list}>
              {list.passkeys.map((p) => (
                <li key={p.id} className={s.row}>
                  <span className={s.rowGlyph} aria-hidden="true">
                    <UnlockGlyph size={18} />
                  </span>
                  <span className={s.rowText}>
                    <span className={s.rowName}>
                      {p.name}
                      {p.credentialId === here ? <span className={`${s.chip} ${s.chipHere}`}>This device</span> : null}
                      {p.synced ? <span className={s.chip}>Synced</span> : null}
                    </span>
                    <span className={s.rowMeta}>
                      Added {DAY.format(new Date(p.createdAt))} · {p.lastUsedAt ? `used ${ago(p.lastUsedAt, now)}` : 'not used yet'}
                    </span>
                  </span>
                  <Button intent="ghost" size="sm" loading={busy === p.id} disabled={busy !== null && busy !== p.id} onClick={() => void remove(p.id, p.name)}>
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {waiting ? (
            <div className={s.confirm} role="group" aria-label="Confirm it is you">
              <p className={s.confirmTitle}>{waiting.kind === 'add' ? 'Confirm it is you to add a device' : `Confirm it is you to remove ${waiting.name}`}</p>
              {confirmOptions ? (
                <Button intent="primary" fullWidth loading={busy === 'confirm-passkey'} onClick={() => void confirmWithPasskey()}>
                  <span className={s.withGlyph}>
                    <UnlockGlyph size={18} />
                    Confirm with {word ?? 'a passkey'}
                  </span>
                </Button>
              ) : null}
              <form
                className={s.codeRow}
                onSubmit={(e) => {
                  e.preventDefault();
                  void confirmWithCode();
                }}
              >
                <OtpInput label="Authenticator code" value={code} onChange={setCode} invalid={Boolean(error) && busy === null} />
                <div className={s.codeActions}>
                  <Button intent="ghost" onClick={() => (setWaiting(null), setCode(''), setError(null))}>
                    Cancel
                  </Button>
                  <Button type="submit" intent={confirmOptions ? 'secondary' : 'primary'} loading={busy === 'confirm'} disabled={code.length !== 6}>
                    Confirm
                  </Button>
                </div>
              </form>
            </div>
          ) : null}

          {error ? (
            <p className={s.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>

        {!waiting ? (
          <div className={s.foot}>
            {!supported ? (
              <p className={s.quiet}>This browser cannot hold a passkey. Open the desk in Safari, Chrome or Edge to add one.</p>
            ) : here ? (
              // This device signs in already: nothing to press here. Every other device adds itself.
              <div className={s.on}>
                <span className={s.onMark} aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
                <p className={s.onText}>
                  <strong>{word ?? 'A passkey'} is on for this device</strong>
                  For another phone or computer, sign in there once with the code and turn it on.
                </p>
              </div>
            ) : (
              <Button intent="primary" fullWidth loading={busy === 'add'} disabled={list === null || (busy !== null && busy !== 'add')} onClick={() => void add()}>
                <span className={s.withGlyph}>
                  <UnlockGlyph size={18} />
                  {addLabel}
                </span>
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
