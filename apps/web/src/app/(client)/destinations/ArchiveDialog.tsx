'use client';

import { useEffect, useState } from 'react';
import { ConfirmPanel, SecondFactorNeeded } from '../../../components/Confirm.tsx';
import { BANK_WORDS } from '../../../content/window/bank.ts';
import { ARCHIVE_WORDS } from '../../../content/window/upi.ts';
import { say } from '../../../i18n/lang.ts';
import { archiveBankAccountAction, archiveWalletAction } from '../../../server/actions/client.ts';
import { archiveUpiIdAction } from '../../../server/actions/upi.ts';
import { useLang } from '../../../components/window/words.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { useGuarded } from '../_workspace/useGuarded.ts';
import shell from '../shell.module.css';
import styles from './archive.module.css';

export interface ArchiveTarget {
  readonly kind: 'bank' | 'wallet' | 'upi';
  readonly id: string;
  /** How the client knows it: "HDFC Bank •••• 8219", "Treasury wallet". */
  readonly name: string;
  /** A UPI ID still waiting for INRP2P: withdrawn, not archived — nothing was ever paid to it. */
  readonly pending?: boolean;
}

/** As the record keeps them, whatever language they were read in. */
const REASONS = ['No longer used', 'Account closed', 'Details changed', 'Other'] as const;

/**
 * Archiving a destination: one decision, said plainly — nothing is paid to it again, and it cannot be brought back
 * (S8: destinations are archived, never edited; a changed account is a new one). The reason is for the record and the
 * desk; a code from another factor than the sign-in confirms it, in the same card (ADR 0026).
 */
export function ArchiveDialog({ target, onClose }: { target: ArchiveTarget | null; onClose: () => void }) {
  const lang = useLang();
  const x = ARCHIVE_WORDS[lang];
  const verb = target?.pending ? BANK_WORDS[lang].withdraw : BANK_WORDS[lang].archive;
  const title = say(target?.pending ? x.withdraw : x.archive, { name: target?.name ?? '' });
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [other, setOther] = useState('');
  const text = reason === 'Other' ? other.trim() : reason;
  const guarded = useGuarded((key) =>
    target!.kind === 'bank'
      ? archiveBankAccountAction({ bankAccountId: target!.id, reason: text }, key)
      : target!.kind === 'upi'
        ? archiveUpiIdAction({ upiId: target!.id, reason: text }, key)
        : archiveWalletAction({ walletId: target!.id, reason: text }, key),
  );
  const { reset } = guarded;

  useEffect(() => {
    if (!target) return;
    setReason(REASONS[0]);
    setOther('');
    reset();
    // A new target is a new decision: its own reason, its own key.
  }, [target, reset]);

  return (
    <Sheet
      open={target !== null}
      onClose={onClose}
      locked={guarded.busy}
      variant="dialog"
      title={title}
      description={target?.pending ? x.pending : target ? x[target.kind] : undefined}
      footer={
        guarded.confirmWith || guarded.needsFactor ? undefined : (
          <>
            <button type="button" className={shell.secondaryAction} onClick={onClose} disabled={guarded.busy}>
              {x.keep}
            </button>
            <button
              type="button"
              className={styles.dangerAction}
              disabled={guarded.busy || text.length < 3}
              onClick={async () => {
                if (await guarded.run()) onClose();
              }}
            >
              {verb}
            </button>
          </>
        )
      }
    >
      <div className={styles.archiveBody}>
        {guarded.confirmWith ? (
          <ConfirmPanel
            embedded
            factors={guarded.confirmWith.factors}
            purpose={guarded.confirmWith.purpose}
            summary={title}
            onCancel={onClose}
            onVerified={async () => {
              const problem = await guarded.retry();
              if (!problem) onClose();
              return problem;
            }}
          />
        ) : guarded.needsFactor ? (
          <SecondFactorNeeded summary={title} onCancel={onClose} />
        ) : (
          <fieldset className={styles.reasons}>
            <legend className={styles.reasonsLegend}>{x.why}</legend>
            {REASONS.map((r, i) => (
              <label key={r} className={styles.reason}>
                <input type="radio" name="archive-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                <span>{x.reasons[i]}</span>
              </label>
            ))}
            {reason === 'Other' ? (
              <textarea
                className={styles.reasonText}
                rows={2}
                maxLength={300}
                placeholder={x.otherLike}
                value={other}
                onChange={(e) => setOther(e.target.value)}
                aria-label={x.reason}
                autoFocus
              />
            ) : null}
          </fieldset>
        )}
        {guarded.error ? (
          <p className={shell.error} role="alert">
            {guarded.error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
