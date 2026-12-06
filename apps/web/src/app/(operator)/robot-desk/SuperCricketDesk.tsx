'use client';

import type { PlayDesk, PrizeDeskDay } from '@inrp2p/robot';
import { restoreBatterAction, setPlayPolicyAction, strikeBatterAction } from '../../../server/actions/robot-desk.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { Figures, SwitchCard } from '../_desk/ui.tsx';
import d from '../_desk/desk.module.css';
import { PrizeDesk } from './PrizeDesk.tsx';

const when = (iso: string): string => `${new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} IST`;

/**
 * SuperCricket on the desk (ADR 0048): whether the day's table — and with it the Orange Cap — is kept (the owner, step-up,
 * a reason), today's top, and a hand on it: anybody can be taken off the tables with a reason, and put back. On a prize
 * day (ADR 0050) the owner closes the day, and records each prize sent from his own wallet, or not paid; nothing is sent
 * from here.
 */
export function SuperCricketDesk({
  desk,
  prizes = [],
  canConfigure,
  canStrike,
  canPay = false,
}: {
  desk: PlayDesk;
  prizes?: readonly PrizeDeskDay[];
  canConfigure: boolean;
  canStrike: boolean;
  canPay?: boolean;
}) {
  const cmd = useCommand();
  const on = desk.policy.board === 'ON';
  const top = desk.rows.filter((r) => r.struck === null);
  const struck = desk.rows.filter((r) => r.struck !== null);

  return (
    <>
      {cmd.dialog}
      <SwitchCard
        icon="bhai"
        testId="supercricket-desk"
        title="SuperCricket table"
        about="Everybody bats the same balls each India day. A signed-in person’s best goes on the day’s table under the name they choose; the top score wears the Orange Cap, and whoever it leaves is told once. Off, the game is still a game: no table, no cap."
        on={on}
        action={
          canConfigure ? (
            <GuardedAction
              label={on ? 'Switch the table off' : 'Switch the table on'}
              tone={on ? 'danger' : 'neutral'}
              trigger={on ? 'secondary' : 'primary'}
              stepUp
              reasonLabel="Reason"
              minReason={10}
              consequence={on
                ? 'Innings stop going on the table from now; the table and the cap disappear from the game and its page. What was played stays recorded.'
                : 'Every innings played from now goes on the day’s table, and the top score wears the Orange Cap.'}
              busy={cmd.busy}
              onConfirm={async (reason) => (await cmd.run(on ? 'Table switched off' : 'Table switched on', (k) => setPlayPolicyAction({ expectedPolicyId: desk.policy.id, board: on ? 'OFF' : 'ON', reason }, k))).ok}
            />
          ) : null
        }
      >
        <Figures
          label={`SuperCricket on ${desk.day}`}
          items={[
            { key: 'i', label: 'innings today', value: desk.innings },
            { key: 'p', label: 'on today’s table', value: desk.players },
            { key: 't', label: 'too regular to be a person', value: desk.tooTrue, ...(desk.tooTrue > 0 ? { tone: 'warning' as const } : {}) },
            { key: 's', label: 'taken off the tables', value: struck.length, ...(struck.length > 0 ? { tone: 'muted' as const } : {}) },
          ]}
        />

        <div className={d.stackTight}>
          <p className={d.eyebrowLine}>Today’s top ({top.length})</p>
          {top.length === 0 ? <p className={d.fieldHint}>Nobody on today’s table yet.</p> : null}
          {top.map((r) => (
            <div key={r.userId} className={d.listRow}>
              <strong>#{r.place}</strong>
              <span>{r.name}</span>
              <span className={d.muted}>{r.runs} runs{r.place === 1 ? ' · Orange Cap' : ''}</span>
              {canStrike ? (
                <GuardedAction
                  label="Take off the table"
                  tone="danger"
                  reasonLabel="Reason"
                  minReason={5}
                  consequence={`${r.name} leaves every table, today’s and any later one, until put back. If they wear the cap, it goes to the next name, and nobody is told.`}
                  busy={cmd.busy}
                  onConfirm={async (reason) => (await cmd.run('Taken off the table', (k) => strikeBatterAction({ userId: r.userId, reason }, k))).ok}
                />
              ) : null}
            </div>
          ))}
        </div>

        {struck.length > 0 ? (
          <div className={d.stackTight}>
            <p className={d.eyebrowLine}>Taken off ({struck.length})</p>
            {struck.map((r) => (
              <div key={r.userId} className={d.listRow}>
                <strong>{r.name}</strong>
                <span className={d.muted}>{r.struck!.reason}</span>
                <span className={d.muted}>{when(r.struck!.at)}</span>
                {canStrike ? (
                  <GuardedAction
                    label="Put back"
                    reasonLabel="Reason"
                    minReason={5}
                    consequence={`${r.name} stands on the tables again, with the innings they played.`}
                    busy={cmd.busy}
                    onConfirm={async (reason) => (await cmd.run('Put back on the table', (k) => restoreBatterAction({ userId: r.userId, reason }, k))).ok}
                  />
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <PrizeDesk days={prizes} canConfigure={canConfigure} canPay={canPay} canStrike={canStrike} />
      </SwitchCard>
    </>
  );
}
