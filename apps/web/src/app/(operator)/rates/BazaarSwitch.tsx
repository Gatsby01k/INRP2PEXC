'use client';

import { formatIstTime } from '@inrp2p/ui/format';
import { setPeerPolicyAction } from '../../../server/actions/pricing.ts';
import { useCommand } from '../../../components/useCommand.tsx';
import { GuardedAction } from '../_desk/GuardedAction.tsx';
import { Figures, SwitchCard } from '../_desk/ui.tsx';

export interface BazaarSwitchView {
  /** Clients meet clients (ADR 0033) is on: Bazaar is one way two clients meet, so it needs it. */
  readonly meetings: boolean;
  readonly on: boolean;
  readonly next: string;
  readonly buyers: number;
  readonly sellers: number;
  /** The last closed sessions, newest first. */
  readonly recent: readonly { readonly at: string; readonly deals: number; readonly usdt: string; readonly kept: number }[];
}

/**
 * ADR 0054: Bhai ka Bazaar. Off by default; switched on, a waiting client may take a seat for the next session — 13:00 or
 * 22:00 IST — and at that minute Bhai meets the seated buyers with the seated sellers at the market's rate, and the deals
 * start with no second yes. A person's change, with the reason and a fresh authenticator code.
 */
export function BazaarSwitch({ view, canSet }: { view: BazaarSwitchView; canSet: boolean }) {
  const cmd = useCommand();
  const deals = view.recent.reduce((n, s) => n + s.deals, 0);
  const usdt = view.recent.reduce((n, s) => n + Number(s.usdt), 0);
  const last = view.recent[0];
  const set = (on: boolean) => async (reason: string) =>
    (await cmd.run(on ? 'Open Bazaar' : 'Close Bazaar', (k) => setPeerPolicyAction({ enabled: view.meetings, bazaar: on, reason }, k))).ok;

  return (
    <>
      {cmd.dialog}
      <SwitchCard
        id="bazaar"
        icon="bhai"
        title="Bhai ka Bazaar"
        about="Twice a day, at 13:00 and 22:00 IST, Bhai meets every seated buyer with the best seated seller at the market’s rate. A seat is the client’s yes, so the deal starts by itself."
        on={view.on}
        note={view.meetings ? null : 'Needs “Clients meet clients” on first.'}
        action={
          canSet ? (
            <GuardedAction
              label={view.on ? 'Close Bazaar' : 'Open Bazaar'}
              tone={view.on ? 'danger' : 'neutral'}
              trigger={view.on ? 'secondary' : 'primary'}
              stepUp
              reasonLabel="Reason"
              minReason={10}
              disabled={!view.on && !view.meetings}
              disabledReason={!view.on && !view.meetings ? 'Switch on “Clients meet clients” first.' : null}
              consequence={view.on
                ? 'No session runs and no seat is offered. Seats already taken stay on their requests and count again if Bazaar opens again; deals already started run to their end.'
                : 'Waiting clients are offered a seat for the next session, clients whose request went unserved are invited an hour before, and at 13:00 and 22:00 IST seated buyers and sellers meet and their deals start with no second yes.'}
              busy={cmd.busy}
              onConfirm={set(!view.on)}
            />
          ) : null
        }
      >
        <Figures
          label="Bazaar"
          items={[
            { key: 'next', label: 'next session', value: `${formatIstTime(new Date(view.next))} IST` },
            { key: 'buyers', label: `buyer${view.buyers === 1 ? '' : 's'} seated`, value: view.buyers },
            { key: 'sellers', label: `seller${view.sellers === 1 ? '' : 's'} seated`, value: view.sellers },
            { key: 'deals', label: view.recent.length === 0 ? 'deals so far' : `deals in the last ${view.recent.length === 1 ? 'session' : `${view.recent.length} sessions`}`, value: deals },
            { key: 'usdt', label: 'USDT dealt in them', value: usdt.toLocaleString('en-IN') },
            ...(last ? [{ key: 'kept', label: `seat${last.kept === 1 ? '' : 's'} kept after the last`, value: last.kept }] : []),
          ]}
        />
      </SwitchCard>
    </>
  );
}
