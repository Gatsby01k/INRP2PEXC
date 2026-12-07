import type { ReactNode } from 'react';
import robot from '../robot/stills/robot-cricket.webp';
import { Ground, Stumps } from '../../../supercricket/parts.tsx';
import s from '../../../supercricket/supercricket.module.css';
import c from './cricket.module.css';

/**
 * The ground a public game page opens on (ADR 0051): the game's own stage — the mark's orange, the boundary rope, Bhai at
 * the crease with the stumps beside him — carrying the page's heading, what it says, the day's prize if it has one, and
 * the way into the game (`door`, the page's one island). Drawn on the server, so the heading and the words are in the
 * HTML a search engine reads.
 */
export function GameStage({ chip, title, soft, lede, prize, door, fine }: {
  readonly chip: string;
  readonly title: string;
  /** The heading's second, quieter line: "with Bhai", or a match's "1st ODI · Delhi". */
  readonly soft: string;
  readonly lede: string;
  readonly prize?: ReactNode;
  readonly door: ReactNode;
  readonly fine: string;
}) {
  return (
    <section className={`${c.field} ${s.stage}`} aria-labelledby="game-title">
      <Ground />
      <div className={s.crease} aria-hidden="true">
        <Stumps className={s.stumps} />
        <img className={s.bhai} src={robot.src} width={robot.width} height={robot.height} alt="" decoding="async" fetchPriority="high" />
      </div>
      <div className={s.copy}>
        <span className={s.chip}>
          <i className={s.dot} aria-hidden="true" />
          {chip}
        </span>
        <h1 id="game-title" className={`${s.title} ${c.display}`}>
          {title}
          <span className={s.soft}> {soft}</span>
        </h1>
        <p className={s.lede}>{lede}</p>
        {prize}
        {door}
        <p className={s.fine}>{fine}</p>
      </div>
    </section>
  );
}
