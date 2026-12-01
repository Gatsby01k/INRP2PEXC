import Link from 'next/link';
import type { TraderHome } from '@inrp2p/traders';
import { Amount } from '../../../../components/Amount.tsx';
import { RobotFigure } from '../../_assistant/RobotFigure.tsx';
import type { AssistantState } from '../../_assistant/model.ts';
import { RobotSays } from '../../_robot/RobotSays.tsx';
import type { Speech } from '../../_robot/speech.ts';
import { ArrowIcon } from '../../_workspace/icons.tsx';
import { StateRing } from '../../_workspace/StateRing.tsx';
import { usdt } from './format.ts';
import shell from '../../shell.module.css';
import stage from '../../exchange/stage.module.css';
import ds from '../../trades/[tradeRef]/deal-stage.module.css';
import styles from './pitch.module.css';

/**
 * An application under review (or refused), as the stage every move has: what the page's own state says
 * (`traderHomeAssistant`) on the mark's orange — and, while the Security Reserve is still to send, that as the move,
 * its amount as the monument and the way to the address. The checklist under it stays the list of steps.
 */
export function ReviewStage({ home, state }: { home: TraderHome; state: AssistantState }) {
  const left = home.review?.reserveToSend && /[1-9]/.test(home.review.reserveToSend) ? usdt(home.review.reserveToSend) : null;
  const refused = home.state === 'REJECTED' || state.mood === 'alert';
  const yours = left !== null && !refused;
  const speech: Speech = yours
    ? { key: 'traders:review:reserve', tone: 'calm', lines: ['It proves the wallet is yours.', 'And it stays yours: it is not spent on deals.'] }
    : refused
      ? { key: 'traders:review:refused', tone: 'calm', lines: ['Nothing of yours is held for it.'] }
      : { key: 'traders:review:waiting', tone: 'calm', lines: ['I’ll tell you the moment it’s decided.', 'Here, and in Notifications.'] };
  return (
    <section className={`${shell.brandField} ${stage.stage} ${ds.stage} ${styles.pitch}`} aria-labelledby="review-title" data-robot-target="panel">
      <div className={`${stage.halo} ${ds.halo}`} aria-hidden="true">
        <i />
      </div>
      <RobotFigure mood={state.mood} className={`${stage.robot} ${ds.robot}`} talk />

      <header className={ds.head}>
        <span className={`${stage.chip} ${ds.chip}`} data-beat={yours ? 'mine' : undefined}>
          <StateRing state={yours ? 'turn' : refused ? 'hold' : 'check'} className={ds.chipRing} />
          {yours ? `Your move · ${state.label.toLowerCase()}` : state.label}
        </span>
      </header>

      <div className={ds.move}>
        {yours ? (
          <>
            <h2 id="review-title" className={ds.label}>
              Send to your Security Reserve
            </h2>
            <p className={ds.figure}>
              <Amount value={left} />
            </p>
            <p className={ds.line}>{state.body}</p>
          </>
        ) : (
          <>
            <h2 id="review-title" className={ds.question}>
              {state.title}
            </h2>
            <p className={ds.line}>{state.body}</p>
          </>
        )}
      </div>

      <div className={styles.go}>
        {yours ? (
          <Link className={stage.accept} href="/traders/reserve" data-robot-target="cta">
            Show the address
            <ArrowIcon className={shell.actionIcon} />
          </Link>
        ) : null}
        <RobotSays speech={speech} className={styles.hello} />
      </div>
    </section>
  );
}
