'use client';

import { useRef, useState } from 'react';
import { QrCode } from '@inrp2p/ui';
import { ConfirmPanel } from '../../../components/Confirm.tsx';
import { type ConfirmFactor, confirmFactorsOf } from '../../../components/confirm-factors.ts';
import { readTotpUri } from '../../../components/TotpEnrolment.tsx';
import { CodeField } from '../../../components/door/CodeField.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { Tick } from '../../../components/window/Slip.tsx';
import { CopyKey } from '../../../components/window/copy.tsx';
import w from '../../../components/window/window.module.css';
import { SECURE_WORDS } from '../../../content/window/secure.ts';
import { say } from '../../../i18n/lang.ts';
import { Key } from '../_window/Key.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { Check } from './Field.tsx';
import s from './secure.module.css';

type Stage = 'intro' | 'confirm' | 'scan' | 'codes' | 'verify';

const groups = (secret: string) => secret.replace(/\s+/g, '').match(/.{1,4}/g)?.join(' ') ?? secret;

async function post(path: string, body: unknown): Promise<Response | null> {
  try {
    return await fetch(`/api/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return null;
  }
}

/**
 * Setting up the client's authenticator — the factor that confirms every change to where they are paid (TD-11,
 * SECURITY §2.2) — as three short steps: scan the key into an app, keep the recovery codes, prove it works.
 *
 * Setting one up is a change of how the person confirms (ADR 0026): with Telegram connected, Better Auth asks first for
 * a code from the factor they did not sign in with; with the email alone, for a sign-in or code in the last ten minutes.
 * Either way the person is not sent away: the confirmation is asked for here, then the set-up goes on. Nothing is
 * enrolled until the app's code is accepted, and that acceptance is also this session's step-up — so the change that
 * follows asks for nothing more.
 */
export function SecureAccount({ email, onDone, embedded = false }: { email: string; onDone: () => void; /** Inside a task with steps of its own. */ embedded?: boolean }) {
  const x = SECURE_WORDS[useLang()];
  const [stage, setStage] = useState<Stage>('intro');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] } | null>(null);
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState('');
  const [confirmWith, setConfirmWith] = useState<ConfirmFactor[] | null>(null);
  const field = useRef<HTMLInputElement>(null);

  /** Asks Better Auth for a new authenticator. A refusal that names factors is a confirmation to give first. */
  const enable = async (): Promise<'OK' | 'CONFIRM' | 'FAILED'> => {
    const res = await post('/two-factor/enable', {});
    const json = (await res?.json().catch(() => null)) as { totpURI?: string; backupCodes?: string[] } & Record<string, unknown> | null;
    if (res?.ok && json?.totpURI && json.backupCodes) {
      setSetup({ totpURI: json.totpURI, backupCodes: json.backupCodes });
      setStage('scan');
      return 'OK';
    }
    const factors = confirmFactorsOf(json ?? undefined);
    if (res?.status === 403 && factors && factors.length > 0) {
      setConfirmWith(factors);
      setStage('confirm');
      return 'CONFIRM';
    }
    return 'FAILED';
  };

  const begin = async () => {
    setBusy(true);
    setError(null);
    try {
      if ((await enable()) === 'FAILED') setError(x.app.failed);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await post('/two-factor/verify-totp', { code });
      if (!res?.ok) {
        setError(x.app.check.wrong);
        field.current?.select();
        return;
      }
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    if (!setup) return;
    const text = `INRP2P Exchange — authenticator recovery codes\n${email}\n\nEach code works once.\n\n${setup.backupCodes.join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inrp2p-recovery-codes.txt';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (stage === 'intro') {
    return (
      <div className={s.flow}>
        <Part title={x.app.title}>{x.app.body}</Part>
        <ul className={s.points}>
          {x.app.points.map((line) => (
            <li key={line}>
              <Tick />
              {line}
            </li>
          ))}
        </ul>
        {error ? <Trouble>{error}</Trouble> : null}
        <Key tone="black" onClick={() => void begin()} busy={busy}>
          {x.app.key}
        </Key>
      </div>
    );
  }

  if (stage === 'confirm' && confirmWith) {
    return (
      <div className={s.flow}>
        <Part title={x.me}>{x.app.first}</Part>
        <ConfirmPanel
          embedded
          factors={confirmWith}
          purpose="SECURITY"
          summary="Set up an authenticator"
          onVerified={async () => {
            const out = await enable();
            return out === 'OK' ? null : out === 'CONFIRM' ? x.notYet : x.app.failed;
          }}
        />
      </div>
    );
  }

  const { secret, label: issued } = setup ? readTotpUri(setup.totpURI) : { secret: '', label: '' };
  const name = issued.includes(':') ? issued.slice(issued.indexOf(':') + 1) : issued;
  const at = stage === 'scan' ? 0 : stage === 'codes' ? 1 : 2;

  return (
    <div className={s.flow}>
      <ol className={s.steps} data-embedded={embedded || undefined} aria-label={x.app.steps.label}>
        {x.app.steps.names.map((step, i) => (
          <li key={step} data-state={i < at ? 'done' : i === at ? 'current' : 'next'} {...(i === at ? { 'aria-current': 'step' as const } : {})}>
            {step}
          </li>
        ))}
      </ol>

      {stage === 'scan' && setup ? (
        <>
          <div className={s.scan}>
            <QrCode value={setup.totpURI} label={x.app.scan.qr} className={s.qr} />
            <div>
              <Part title={x.app.scan.title}>{x.app.scan.body}</Part>
              <a className={`${w.text} ${s.link}`} href={setup.totpURI}>
                {x.app.scan.open}
              </a>
            </div>
          </div>
          <div className={s.secret}>
            <p>{say(x.app.scan.key, { name })}</p>
            <code>{groups(secret)}</code>
            <CopyKey value={secret} label={x.copy} done={x.copied} />
          </div>
          <Key tone="black" onClick={() => setStage('codes')}>
            {x.app.scan.next}
          </Key>
        </>
      ) : null}

      {stage === 'codes' && setup ? (
        <>
          <Part title={x.app.codes.title}>{x.app.codes.body}</Part>
          <ol className={s.codes} aria-label={x.app.codes.list}>
            {setup.backupCodes.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ol>
          <div className={s.pair}>
            <CopyKey value={setup.backupCodes.join('\n')} label={x.copy} done={x.copied} />
            <Key tone="paper" size="sm" onClick={download}>
              {x.app.codes.file}
            </Key>
          </div>
          <Check checked={saved} onChange={setSaved}>
            {x.app.codes.saved}
          </Check>
          <Key tone="black" disabled={!saved} onClick={() => setStage('verify')}>
            {x.app.codes.next}
          </Key>
        </>
      ) : null}

      {stage === 'verify' ? (
        <form
          className={s.flow}
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 6) void verify();
          }}
        >
          <Part title={x.app.check.title}>{x.app.check.body}</Part>
          <CodeField label={x.app.check.label} value={code} onChange={setCode} invalid={Boolean(error)} inputRef={field} autoFocus />
          {error ? <Trouble>{error}</Trouble> : null}
          <Key type="submit" tone="black" disabled={code.length !== 6} busy={busy}>
            {x.app.check.key}
          </Key>
          <button type="button" className={`${w.text} ${s.back}`} onClick={() => setStage('scan')}>
            {x.app.check.back}
          </button>
        </form>
      ) : null}
    </div>
  );
}

/** What this step is, and what to do in it. */
export function Part({ title, children }: { title: string; children: string }) {
  return (
    <div className={s.part}>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
