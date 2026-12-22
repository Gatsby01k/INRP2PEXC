'use client';

import type { TraderHome } from '@inrp2p/traders';
import { type Frame, frameOf } from '../../../../components/window/OwnWindow.tsx';
import { visorTime } from '../../../../components/window/Window.tsx';
import w from '../../../../components/window/window.module.css';
import { useCommand } from '../../../../components/useCommand.tsx';
import { setAvailabilityAction } from '../../../../server/actions/traders.ts';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { type BoardPrice, PriceBoard } from '../../_own/PriceBoard.tsx';
import { ShutterSwitch } from '../../_own/ShutterSwitch.tsx';
import f from '../../_own/front.module.css';
import { dueFirst } from './DueSlip.tsx';
import { amountIn, isZero, plainRate, sentence, toSendUsdt } from './format.ts';
import { ready, sidesTakingNothing, startProgress, switchOf } from './standing.ts';

/** The enamel of a trader's window: its desk's, or — until it opens one — the colour its own number gives it. */
export const frameOfTrader = (home: TraderHome): Frame => (home.desk ? frameOf(home.desk.no) : home.ref ? frameOf(Number(home.ref.replace(/\D+/g, '')) || 1) : 'blue');

/** One side as the board shows it: its rate in lights, and the size of an order it takes. */
function onBoard(home: TraderHome, side: 'BUY_USDT' | 'SELL_USDT'): BoardPrice {
  const label = side === 'BUY_USDT' ? 'You buy at' : 'You sell at';
  const b = home.blocks.find((x) => x.side === side);
  if (!b) return { label, figure: null, none: 'Not offered' };
  const size = b.minOrder && b.maxOrder ? `${amountIn(b.currency, b.minOrder).replace(' USDT', '')} – ${amountIn(b.currency, b.maxOrder)} an order` : 'no order size yet';
  return {
    label,
    figure: b.rate ? plainRate(b.rate) : null,
    none: b.rateBasis === 'MARKET' ? 'Waiting for the market' : 'Not set',
    note: b.status === 'ACTIVE' ? size : 'paused',
    off: b.status !== 'ACTIVE',
  };
}

/** What the wall says over the papers: the orders that wait first, else what still keeps the window shut, else that it is open. */
function saying(home: TraderHome): { says: string; sub: string; told: boolean } {
  const due = home.active.filter((o) => o.stage === 'YOUR_TURN').length;
  const others = home.active.length - due;
  const rest = others > 0 ? `${others} more ${others === 1 ? 'is' : 'are'} with the other side or being checked.` : 'Nothing else is open.';
  if (home.offers.length > 0) return { says: home.offers.length === 1 ? 'A new order for you' : `${home.offers.length} new orders for you`, sub: 'At your price. Take it before its time runs out.', told: true };
  if (due > 0) return { says: due === 1 ? 'One order waits for you' : `${due} orders wait for you`, sub: rest, told: true };
  if (home.state === 'PAUSED' || home.issues.includes('ASSIGNMENTS_DISABLED')) {
    return { says: 'New orders are paused by INRP2P', sub: `${home.controlNote ? `${sentence(home.controlNote)} ` : ''}Orders already started carry on.`, told: false };
  }
  if (home.issues.includes('DESTINATIONS_INACTIVE')) return { says: 'New orders wait', sub: 'Your bank account or wallet has to be replaced first.', told: false };
  const { reserve, price } = ready(home);
  if (!reserve) {
    const { toSend } = startProgress(home);
    if (home.reserve && !isZero(home.reserve.balance)) return { says: 'Your reserve is short', sub: 'New orders wait until it is whole again.', told: false };
    return { says: 'Your reserve comes first', sub: `Send ${toSend ? toSendUsdt(toSend) : 'it'}, and orders can come to you.`, told: false };
  }
  if (!price) return { says: 'Set your prices', sub: 'It takes a minute. Then orders come to you.', told: false };
  if (!home.available) return { says: 'Your window is closed', sub: 'Open it, and orders come to you at your prices.', told: false };
  // Open, and still no order can come: every side is paused, unpriced or used up. The wall says which, and “Change” is beside it.
  const stuck = sidesTakingNothing(home);
  if (stuck) return { says: 'No order can reach you', sub: `${stuck}. Press Change to fix it.`, told: false };
  const waiting = home.waiting.reduce((n, d) => n + d.count, 0);
  if (waiting > 0) return { says: waiting === 1 ? 'Someone wants your price' : `${waiting} people want a price`, sub: 'Nobody on INRP2P has one for them yet.', told: true };
  if (home.active.length > 0) return { says: 'Nothing waits for you', sub: `${home.active.length} open ${home.active.length === 1 ? 'order is' : 'orders are'} with the other side or being checked.`, told: false };
  return { says: 'Your window is open', sub: 'Orders come to you here, at your prices.', told: false };
}

/** The top of a working trader's page: its own window, its switch, what is happening, and its two prices in lights. */
export function TraderFront({ home, name, now, onChange }: { home: TraderHome; name: string; now: number; onChange: () => void }) {
  const { run, busy, error, dialog } = useCommand();
  const paused = home.state === 'PAUSED';
  const { shown, on, open } = switchOf(home);
  const { says, sub, told } = saying(home);
  const first = dueFirst(home);
  const left = first?.dueBy ? Date.parse(first.dueBy) - now : null;
  return (
    <OwnFront
      title="Traders"
      name={home.desk?.name ?? name}
      deskNo={home.desk?.no ?? null}
      frame={frameOfTrader(home)}
      shut={!open}
      words={left !== null && left > 0 ? visorTime(left) : null}
      says={says}
      sub={sub}
      told={told}
      tag={<span className={f.ref}>{home.ref}</span>}
      keys={
        <>
          {shown ? (
            <ShutterSwitch
              on={on}
              label="Taking new orders"
              up={open ? 'Open' : 'Waiting'}
              down={paused ? 'Paused' : 'Closed'}
              disabled={busy || paused || !home.canAct}
              why={home.canAct ? undefined : 'Someone who can accept quotes for your account switches this'}
              onToggle={() => void run(on ? 'Close the window' : 'Open the window', (key) => setAvailabilityAction({ available: !on }, key))}
            />
          ) : null}
          {error ? (
            <p className={f.error} role="alert">
              {sentence(error)}
            </p>
          ) : null}
          {dialog}
        </>
      }
      board={
        <PriceBoard label="Your board" prices={[onBoard(home, 'BUY_USDT'), onBoard(home, 'SELL_USDT')]}>
          {home.canAct && home.blocks.length > 0 ? (
            <button type="button" className={w.key} data-tone="paper" data-size="sm" onClick={onChange}>
              Change
            </button>
          ) : null}
        </PriceBoard>
      }
    />
  );
}
