'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import { Button } from '../Button/Button.tsx';
import { OtpInput } from '../OtpInput/OtpInput.tsx';
import styles from './StepUpDialog.module.css';

export interface StepUpDialogProps {
  open: boolean;
  /** What will happen after verification, e.g. "Confirm payout ₹2,500,000 · L3". */
  actionSummary: string;
  code: string;
  onCodeChange: (code: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  error?: string;
  busy?: boolean;
  /**
   * A passkey that confirms instead of the code (ADR 0044) — "Confirm with Face ID". Offered first; the code stays under
   * it for a device that has none. `busy` while the device's own prompt is open.
   */
  passkey?: { readonly label: string; readonly icon?: ReactNode; readonly onUse: () => void; readonly busy?: boolean } | undefined;
}

/**
 * Re-verification for step-up actions (SECURITY §2.1). Modal, labelled, Escape cancels. Focus starts on the passkey when
 * one is offered — no keyboard rises on a phone — and on the code otherwise.
 */
export function StepUpDialog({ open, actionSummary, code, onCodeChange, onConfirm, onCancel, error, busy, passkey }: StepUpDialogProps) {
  const titleId = useId();
  const descId = useId();
  const errId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const passkeyRef = useRef<HTMLButtonElement>(null);
  const withPasskey = Boolean(passkey);
  const typed = code.length > 0;
  useEffect(() => {
    if (!open) return;
    if (withPasskey && !typed) passkeyRef.current?.focus();
    else if (!withPasskey) inputRef.current?.focus();
    // Only when the dialog opens or the passkey arrives: typing never moves the focus.
  }, [open, withPasskey]);
  if (!open) return null;
  return (
    <div className={styles.scrim}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className={styles.dialog}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <h2 id={titleId} className={styles.title}>
          Verify to continue
        </h2>
        <p id={descId} className={styles.body}>
          {passkey ? 'Confirm it is you to authorize: ' : 'Enter the 6-digit code from your authenticator app to authorize: '}
          <strong>{actionSummary}</strong>
        </p>
        {passkey ? (
          <>
            <button ref={passkeyRef} type="button" className={styles.passkey} onClick={passkey.onUse} disabled={Boolean(passkey.busy)} aria-busy={passkey.busy ? true : undefined}>
              {passkey.icon ?? null}
              <span>{passkey.label}</span>
            </button>
            <p className={styles.or}>
              <span>or the code from your authenticator</span>
            </p>
          </>
        ) : null}
        <OtpInput label="Authenticator code" value={code} onChange={onCodeChange} invalid={Boolean(error)} inputRef={inputRef} {...(error ? { describedBy: errId } : {})} />
        {error ? (
          <p id={errId} className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button intent="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button intent={passkey ? 'secondary' : 'primary'} onClick={onConfirm} disabled={code.length !== 6} loading={Boolean(busy)}>
            Verify and confirm
          </Button>
        </div>
      </div>
    </div>
  );
}
