import type { ReactNode } from 'react';
import type { RobotMood } from '../../(public)/_landing/robot/cues.ts';
import type { Step } from '../_assistant/model.ts';
import { RobotFigure } from '../_assistant/RobotFigure.tsx';
import shell from '../shell.module.css';
import stage from './stage.module.css';

/**
 * The Exchange's stage before there is a quote to put on it: the mark's orange, the robot in its halo, and one
 * sentence about what is happening — ready for a request, or a request being priced. It is the same stage the firm
 * quote then takes (`QuoteCard`), so the page keeps its shape from the first amount typed to the decision.
 *
 * `steps` is the request's own sequence, drawn as a line of stops along the foot of the stage.
 */
export function StagePanel({
  mood,
  chip,
  refText,
  title,
  body,
  steps,
  children,
  live,
  mini,
  robot,
}: {
  /** What the stage says on a phone instead (mock-up v3): one short block beside the robot, the stage first on the page. */
  mini?: ReactNode;
  mood: RobotMood;
  chip: ReactNode;
  refText?: string | undefined;
  title: string;
  body: ReactNode;
  steps?: readonly Pick<Step, 'label' | 'status' | 'detail'>[] | undefined;
  children?: ReactNode;
  /** The sentence changes as the desk works: announced politely when it does. */
  live?: boolean;
  /** The robot saying it in its own words (`RobotSays`), in place of `body` once it speaks. */
  robot?: ReactNode;
}) {
  return (
    <div className={`${shell.brandField} ${stage.stage}`} data-quiet="" {...(mini ? { 'data-mini': '' } : {})}>
      {mini}
      <div className={stage.halo} aria-hidden="true">
        <i />
      </div>
      <RobotFigure mood={mood} className={stage.robot} talk />

      <header className={stage.stageHead}>
        <span className={stage.chip}>{chip}</span>
        {refText ? <span className={stage.ref}>{refText}</span> : null}
      </header>

      <div className={stage.say} {...(live ? { role: 'status' } : {})}>
        <h2 className={stage.sayTitle}>{title}</h2>
        {robot ?? <p className={stage.sayBody}>{body}</p>}
      </div>

      {children ? <div className={stage.sayActions}>{children}</div> : null}

      {steps && steps.length > 0 ? (
        <ol className={stage.steps}>
          {steps.map((s, i) => (
            <li key={s.label} data-status={s.status}>
              <span className={stage.stepDot} aria-hidden="true">
                {i + 1}
              </span>
              <span className={stage.stepText}>
                <span className={stage.stepLabel}>{s.label}</span>
                {s.detail ? <span className={stage.stepDetail}>{s.detail}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
