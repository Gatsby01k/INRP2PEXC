'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, OtpInput } from '@inrp2p/ui';
import { type TotpSetup, TotpEnrolment } from '../../components/TotpEnrolment.tsx';
import { UnlockGlyph } from '../../components/UnlockGlyph.tsx';
import {
  FRESH_MS, authCall, autofillAvailable, cancelled, creationOptions, credentialJson, deviceRemembered, deviceUnlocks, dismissOffer, offerDismissed,
  passkeysSupported, rememberDevice, requestOptions, unlockWord,
} from '../../components/passkey-client.ts';
import styles from './sign-in.module.css';

type Stage = 'PASSWORD' | 'TOTP' | 'ENROL' | 'OFFER';
type Options = { readonly json: Record<string, unknown>; readonly at: number };

const NOT_ACCEPTED = 'That passkey was not accepted. Try again, or use your password and code.';

/**
 * Two steps, both Better Auth's own endpoints: `sign-in/email` establishes the session and
 * `two-factor/verify-totp` makes it MFA-verified, which is what the proxy requires of every other page. The
 * failure message is deliberately the same whatever went wrong, so this form never tells an attacker which
 * half they got right.
 *
 * An operator without an authenticator yet — the first OWNER after bootstrap, anyone newly provisioned — is taken
 * through setting one up right there (`two-factor/enable` with the password just typed, then the first code): the
 * desk opens only once a code has been verified, so there is still no way in on a password alone.
 *
 * Or one touch (ADR 0044): an operator who added this device signs in with Face ID, Touch ID or Windows Hello — first
 * on the page once this browser has used one, and offered in the email field's own suggestions everywhere. Right after
 * a sign-in with the code, a device that can hold a passkey is offered to become one.
 */
export function SignInForm() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>('PASSWORD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<TotpSetup | null>(null);

  // Passkeys: whether this browser can use one, and what this device calls its lock ("Face ID"), read after mount.
  const [passkey, setPasskey] = useState<{ word: string | null; first: boolean } | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [offer, setOffer] = useState<Options | null>(null);
  const signInOptions = useRef<Options | null>(null);
  const pendingAsk = useRef<AbortController | null>(null);
  const prepare = useRef<() => Promise<void>>(async () => {});
  /** True while the button's own prompt is open: the refresh never pulls the challenge from under it. */
  const pendingAskIsModal = useRef(false);

  const openDesk = useCallback(() => {
    router.push('/');
    router.refresh();
  }, [router]);

  /** Only one passkey prompt may be open at a time: the one waiting in the email field gives way. */
  const stopAsking = () => {
    pendingAsk.current?.abort();
    pendingAsk.current = null;
  };

  const finishPasskey = useCallback(
    async (credential: Credential | null) => {
      setPasskeyBusy(true);
      setError(null);
      let signedIn: boolean;
      try {
        signedIn = (await authCall('/passkey/sign-in', { response: credentialJson(credential) })).ok;
      } catch {
        signedIn = false;
      } finally {
        setPasskeyBusy(false);
      }
      if (signedIn) {
        rememberDevice(credential);
        openDesk();
        return;
      }
      setError(NOT_ACCEPTED);
      // The challenge is spent either way: a new one, and the email field listens again.
      void prepare.current();
    },
    [openDesk],
  );

  useEffect(() => {
    if (passkeysSupported()) setPasskey({ word: unlockWord(), first: deviceRemembered() });
  }, []);

  // One place owns the sign-in challenge on the first step: asks for it, keeps it fresh, and listens through the email
  // field's suggestions (conditional mediation) where the browser offers them.
  useEffect(() => {
    if (stage !== 'PASSWORD' || !passkeysSupported()) return;
    let live = true;
    const run = async () => {
      stopAsking();
      const res = await authCall('/passkey/sign-in-options');
      if (!live) return;
      if (!res.ok || !res.json) {
        signInOptions.current = null;
        return;
      }
      const options = { json: res.json, at: Date.now() };
      signInOptions.current = options;
      if (!(await autofillAvailable()) || !live) return;
      const ask = new AbortController();
      pendingAsk.current = ask;
      navigator.credentials
        .get({ publicKey: requestOptions(options.json), mediation: 'conditional', signal: ask.signal })
        .then((credential) => {
          if (live && pendingAsk.current === ask) void finishPasskey(credential);
        })
        .catch(() => undefined);
    };
    prepare.current = run;
    void run();
    const timer = window.setInterval(() => {
      const held = signInOptions.current;
      if (document.visibilityState === 'visible' && (!held || Date.now() - held.at > FRESH_MS) && !pendingAskIsModal.current) void run();
    }, 30_000);
    return () => {
      live = false;
      window.clearInterval(timer);
      stopAsking();
      prepare.current = async () => {};
    };
  }, [stage, finishPasskey]);

  const signInWithPasskey = async () => {
    setError(null);
    stopAsking();
    let options = signInOptions.current;
    if (!options || Date.now() - options.at > FRESH_MS) {
      setPasskeyBusy(true);
      const res = await authCall('/passkey/sign-in-options');
      setPasskeyBusy(false);
      if (!res.ok || !res.json) {
        setError('The desk could not start a passkey sign-in. Try again.');
        return;
      }
      options = { json: res.json, at: Date.now() };
      signInOptions.current = options;
    }
    const ask = new AbortController();
    pendingAsk.current = ask;
    pendingAskIsModal.current = true;
    let credential: Credential | null;
    try {
      credential = await navigator.credentials.get({ publicKey: requestOptions(options.json), signal: ask.signal });
    } catch (e) {
      if (!cancelled(e)) setError(`${passkey?.word ?? 'A passkey'} is not available on this device just now. Use your password and code.`);
      if (pendingAsk.current === ask) pendingAsk.current = null;
      void prepare.current();
      return;
    } finally {
      pendingAskIsModal.current = false;
    }
    await finishPasskey(credential);
  };

  /** Signed in with the code. A device that can hold a passkey, and has none here yet, is offered one; then the desk. */
  const afterCode = async () => {
    if (passkeysSupported() && !deviceRemembered() && !offerDismissed() && (await deviceUnlocks())) {
      const res = await authCall('/passkey/register-options');
      if (res.ok && res.json) {
        setOffer({ json: res.json, at: Date.now() });
        setStage('OFFER');
        return;
      }
    }
    openDesk();
  };

  const turnOn = async () => {
    let options = offer;
    setError(null);
    setBusy(true);
    try {
      if (!options || Date.now() - options.at > FRESH_MS) {
        const res = await authCall('/passkey/register-options');
        if (!res.ok || !res.json) return openDesk();
        options = { json: res.json, at: Date.now() };
        setOffer(options);
      }
      let credential: Credential | null;
      try {
        credential = await navigator.credentials.create({ publicKey: creationOptions(options.json) });
      } catch (e) {
        // This device already holds one of this operator's passkeys (a synced one): it signs in already.
        if (e instanceof DOMException && e.name === 'InvalidStateError') {
          rememberDevice();
          return openDesk();
        }
        if (!cancelled(e)) setError('It could not be turned on just now. You can do it later from your account menu.');
        return;
      }
      const added = await authCall('/passkey/register', { response: credentialJson(credential) });
      if (!added.ok) {
        setError(added.json?.code === 'PASSKEY_EXISTS' ? 'This device already signs you in.' : 'It could not be turned on just now. You can do it later from your account menu.');
        if (added.json?.code === 'PASSKEY_EXISTS') rememberDevice(credential);
        return;
      }
      rememberDevice(credential);
      openDesk();
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async () => {
    setBusy(true);
    setError(null);
    try {
      const signedIn = await authCall('/sign-in/email', { email, password });
      if (!signedIn.ok) {
        setError(signedIn.status === 0 ? 'The connection dropped. Try again.' : 'That email and password did not match.');
        return;
      }
      if (signedIn.json?.twoFactorRedirect) {
        setStage('TOTP');
        return;
      }
      // No authenticator yet: set one up now, with the password just proven.
      const enabled = await authCall('/two-factor/enable', { password });
      const totpURI = enabled.json?.totpURI;
      const backupCodes = enabled.json?.backupCodes;
      if (!enabled.ok || typeof totpURI !== 'string' || !Array.isArray(backupCodes)) {
        setError('An authenticator could not be set up. Ask the desk owner.');
        return;
      }
      setSetup({ totpURI, backupCodes: backupCodes.map(String) });
      setStage('ENROL');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      if (!(await authCall('/two-factor/verify-totp', { code: value })).ok) {
        setError('That code was not accepted. Try the current one.');
        return;
      }
      await afterCode();
    } finally {
      setBusy(false);
    }
  };

  const errorLine = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;

  if (stage === 'OFFER') {
    const word = passkey?.word;
    return (
      <div className={styles.form}>
        <div className={styles.offer}>
          <span className={styles.offerGlyph} aria-hidden="true">
            <UnlockGlyph size={30} />
          </span>
          <h2 className={styles.offerTitle}>{word ? `Next time, just ${word}` : 'Next time, sign in with a passkey'}</h2>
          <p className={styles.body}>
            Sign in and confirm payouts on this device with {word ?? 'its screen lock'} — no code to type. Your authenticator app keeps working everywhere.
          </p>
        </div>
        <Button intent="primary" fullWidth loading={busy} onClick={() => void turnOn()}>
          {word ? `Turn on ${word}` : 'Create a passkey'}
        </Button>
        <Button
          intent="ghost"
          fullWidth
          disabled={busy}
          onClick={() => {
            dismissOffer();
            openDesk();
          }}
        >
          Not now
        </Button>
        {errorLine}
      </div>
    );
  }

  if (stage === 'ENROL' && setup) {
    return (
      <div className={styles.form}>
        <TotpEnrolment
          setup={setup}
          busy={busy}
          error={error}
          submitLabel="Verify and open the desk"
          onVerify={(c) => {
            setCode(c);
            void verifyCode(c);
          }}
        />
      </div>
    );
  }

  const passkeyButton = passkey ? (
    <Button intent={passkey.first ? 'primary' : 'secondary'} fullWidth loading={passkeyBusy} onClick={() => void signInWithPasskey()}>
      <span className={styles.withGlyph}>
        <UnlockGlyph size={20} />
        {passkey.word ? `Sign in with ${passkey.word}` : 'Sign in with a passkey'}
      </span>
    </Button>
  ) : null;

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        void (stage === 'PASSWORD' ? submitPassword() : verifyCode(code));
      }}
    >
      {stage === 'PASSWORD' ? (
        <>
          {passkey?.first ? (
            <>
              {passkeyButton}
              <p className={styles.or}>
                <span>or with your password</span>
              </p>
            </>
          ) : null}
          <div className="ix-field">
            <label htmlFor="email">Work email</label>
            <input id="email" className="ix-input" type="email" autoComplete="username webauthn" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="ix-field">
            <label htmlFor="password">Password</label>
            <input id="password" className="ix-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <Button type="submit" intent={passkey?.first ? 'secondary' : 'primary'} fullWidth loading={busy} disabled={email === '' || password === ''}>
            Continue
          </Button>
          {passkey && !passkey.first ? (
            <>
              <p className={styles.or}>
                <span>or</span>
              </p>
              {passkeyButton}
            </>
          ) : null}
        </>
      ) : (
        <>
          <OtpInput label="Authenticator code" value={code} onChange={setCode} invalid={Boolean(error)} />
          <Button type="submit" intent="primary" fullWidth loading={busy} disabled={code.length !== 6}>
            Verify and open the desk
          </Button>
        </>
      )}
      {errorLine}
    </form>
  );
}
