import Link from 'next/link';
import type { TraderHome } from '@inrp2p/traders';
import { Amount } from '../../../../components/Amount.tsx';
import { Scout } from '../../../../components/FieldDepth.tsx';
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
        {yours ? null : (
          <>
            <span className={stage.radar} />
            <span className={stage.radar} />
          </>
        )}
        <svg className={stage.haloArcs} viewBox="0 0 400 400" focusable="false">
          <path d="M 27.6 230.4 A 175 175 0 0 1 117.8 45.5" />
          <path d="M 282.2 45.5 A 175 175 0 0 1 372.4 230.4" />
          <path d="M 297.9 345 A 175 175 0 0 1 102.1 345" />
        </svg>
        <svg className={stage.haloOrbit} viewBox="0 0 400 400" focusable="false">
          <circle cx="200" cy="200" r="194" />
          <circle className={stage.haloNode} cx="32" cy="297" r="6" />
          <circle className={stage.haloNode} cx="368" cy="297" r="6" />
        </svg>
        <Scout className={stage.scout} />
      </div>
      <RobotFigure mood={state.mood} className={`${stage.robot} ${ds.robot}`} />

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
