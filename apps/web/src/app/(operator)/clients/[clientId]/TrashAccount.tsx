'use client';

import type { TrashNote } from '@inrp2p/desk';
import { useCommand } from '../../../../components/useCommand.tsx';
import { restoreClientsAction, trashClientsAction } from '../../../../server/actions/desk.ts';
import { GuardedAction } from '../../_desk/GuardedAction.tsx';
import { dateTime } from '../../_desk/format.ts';
import { bookStyles as b } from '../../_book/parts.tsx';
import d from '../../_desk/desk.module.css';
import t from '../trash.module.css';

/** What the trash does to one account, said the same on its page and in the client book's bar. */
export const intoTrash = (name: string) =>
  `${name} leaves every list and every figure of the desk. Its people are signed out and cannot use the exchange; its open requests and offers are withdrawn; if it trades, it goes offline and its desk closes. Deals, money and history stay as they are. Restore brings it back.`;
export const outOfTrash = (name: string) => `${name} comes back as it was, and its people can sign in again. If it trades, it stays offline until it switches on, and its desk comes back paused.`;

/**
 * ADR 0046: one account and the desk's trash. Out of it, the way in — for the owner's own test accounts first; in it,
 * when, by whom and why, and the way back out, as it was.
 */
export function TrashAccount({ clientId, name, trash, canTrash }: { clientId: string; name: string; trash: TrashNote | null; canTrash: boolean }) {
  const cmd = useCommand();
  if (trash) {
    return (
      <div className={t.note}>
        <p className={t.noteLine}>
          Moved to the trash {dateTime(trash.at)} by {trash.by}: <q>{trash.reason}</q>
        </p>
        <p className={t.noteLine}>
          Its people cannot use the exchange, and if it trades it takes no deal. Its deals, money and history are as they were.
        </p>
        {canTrash ? (
          <div className={d.actions}>
            <GuardedAction
              label="Restore"
              confirmLabel={`Restore ${name}`}
              trigger="primary"
              stepUp
              busy={cmd.busy}
              reasonLabel="Why it comes back"
              placeholder="e.g. moved by mistake"
              consequence={outOfTrash(name)}
              onConfirm={async (note) => (await cmd.run(`${name} restored`, (key) => restoreClientsAction({ clientIds: [clientId], note }, key))).ok}
              testId="restore-account"
            />
          </div>
        ) : null}
        {cmd.error ? (
          <p className={d.errorLine} role="alert">
            {cmd.error}
          </p>
        ) : null}
        {cmd.dialog}
      </div>
    );
  }
  if (!canTrash) return null;
  return (
    <>
      <p className={b.quiet} style={{ color: 'var(--text-secondary)' }}>
        Not wanted on the desk — a test account, a double? The trash takes it off every list, and gives it back as it was.
      </p>
      <div className={d.actions}>
        <GuardedAction
          label="Move to the trash"
          confirmLabel={`Move ${name} to the trash`}
          trigger="ghost"
          tone="danger"
          stepUp
          busy={cmd.busy}
          reasonLabel="Why"
          placeholder="e.g. the owner’s own test account"
          consequence={intoTrash(name)}
          onConfirm={async (reason) => (await cmd.run(`${name} moved to the trash`, (key) => trashClientsAction({ clientIds: [clientId], reason }, key))).ok}
          testId="trash-account"
        />
      </div>
      {cmd.error ? (
        <p className={d.errorLine} role="alert">
          {cmd.error}
        </p>
      ) : null}
      {cmd.dialog}
    </>
  );
}
