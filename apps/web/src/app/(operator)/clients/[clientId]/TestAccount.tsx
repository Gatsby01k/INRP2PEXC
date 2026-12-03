'use client';

import { useCommand } from '../../../../components/useCommand.tsx';
import { setTestAccountAction } from '../../../../server/actions/desk.ts';
import { GuardedAction } from '../../_desk/GuardedAction.tsx';
import { bookStyles as b } from '../../_book/parts.tsx';
import d from '../../_desk/desk.module.css';

/**
 * ADR 0045: whether this client is a test account — the owner's own traders and clients, made to try the exchange. A test
 * account trades, settles and is paid like any other; it is only left out of the Pult's real-business figures. Marking it
 * or clearing the mark takes a reason, and the audit keeps both.
 */
export function TestAccount({ clientId, name, test, canManage }: { clientId: string; name: string; test: boolean; canManage: boolean }) {
  const cmd = useCommand();
  return (
    <>
      <p className={b.quiet} style={{ color: 'var(--text-secondary)' }}>
        {test ? 'A test account: its trades are left out of the real-business figures on Today.' : 'A real client: it counts in the real-business figures on Today.'}
      </p>
      {canManage ? (
        <div className={d.actions}>
          <GuardedAction
            label={test ? 'It is a real client' : 'Mark as a test account'}
            trigger="ghost"
            busy={cmd.busy}
            reasonLabel="Reason"
            placeholder={test ? 'e.g. a real person trades on it now' : 'e.g. the owner’s own account, made to try a deal'}
            consequence={
              test
                ? `${name} counts in the real business again: its traders, requests and deals.`
                : `${name} is left out of the real business on Today. It still trades, settles and is paid as before.`
            }
            onConfirm={async (reason) => (await cmd.run(test ? `${name} counts as real` : `${name} marked as a test account`, (key) => setTestAccountAction({ clientId, testAccount: !test, reason }, key))).ok}
            testId="test-account"
          />
        </div>
      ) : null}
      {cmd.error ? (
        <p className={d.errorLine} role="alert">
          {cmd.error}
        </p>
      ) : null}
      {cmd.dialog}
    </>
  );
}
