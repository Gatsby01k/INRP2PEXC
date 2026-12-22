import Link from 'next/link';
import type { TraderHome } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import type { AssistantState } from '../../_assistant/model.ts';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { usdt } from './format.ts';
import { frameOfTrader } from './TraderFront.tsx';

/**
 * An application under review, or refused: the applicant's own window with its shutter down, and on the wall what the
 * page's own state says (`traderHomeAssistant`) — while the Security Reserve is still to send, that as the move, with its
 * amount and the way to the address. The way to a first order is on the paper under it.
 */
export function ReviewFront({ home, name, state }: { home: TraderHome; name: string; state: AssistantState }) {
  const left = home.review?.reserveToSend && /[1-9]/.test(home.review.reserveToSend) ? usdt(home.review.reserveToSend) : null;
  const refused = home.state === 'REJECTED' || state.mood === 'alert';
  const yours = left !== null && !refused;
  return (
    <OwnFront
      title="Traders"
      name={home.application?.fullName ?? name}
      deskNo={null}
      frame={frameOfTrader(home)}
      shut
      tag={home.ref}
      says={yours ? `Send ${left} to your Security Reserve` : state.title}
      sub={state.body}
      cta={
        yours ? (
          <Link className={w.key} data-tone="black" href="/traders/reserve">
            Show the address
          </Link>
        ) : home.state === 'REJECTED' && home.canApply ? (
          <Link className={w.key} data-tone="black" href="/traders/apply">
            Apply again
          </Link>
        ) : null
      }
    />
  );
}
