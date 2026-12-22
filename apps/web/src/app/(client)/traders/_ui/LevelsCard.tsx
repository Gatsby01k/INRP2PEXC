import type { LimitsView, TraderHome } from '@inrp2p/traders';
import { isZero, usdt } from './format.ts';
import { levelAsk } from './levels.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

const LEVEL: Record<LimitsView['level'], string> = { NEW: 'New', PROVEN: 'Proven', TRUSTED: 'Trusted' };

/**
 * The programme's levels as the trader's own ladder (ADR 0024, 0040): what one deal may be at each — the level's own
 * limit, which needs no reserve, plus the free reserve times the level's multiple — what each asks for, and where the
 * trader stands. Read from the projection; nothing is computed here but the words.
 */
export function LevelsCard({ home }: { home: TraderHome }) {
  const levels = home.levels;
  if (!levels) return null;
  const current = home.limits?.level ?? 'NEW';
  const own = levels.some((l) => !isZero(l.baseDeal));
  return (
    <section className={shell.card} aria-labelledby="levels-title">
      <h2 id="levels-title" className={shell.cardTitle}>
        How your limit grows
      </h2>
      <dl className={t.ladder}>
        {levels.map((l) => (
          <div key={l.level} data-here={l.level === current ? '' : undefined}>
            <dt>
              {LEVEL[l.level]}
              {l.level === current ? ' · you are here' : l.deals > 0 || l.days > 0 ? ` · after ${levelAsk(l.deals, l.days)}` : ''}
            </dt>
            <dd>{isZero(l.baseDeal) ? `reserve × ${l.dealX}` : `${usdt(l.baseDeal)} + reserve × ${l.dealX}`}</dd>
          </div>
        ))}
      </dl>
      <p className={t.under}>
        {own ? 'That is one deal. Completed deals move you up, a reserve raises it at once.' : 'That is one deal. Completed deals move you up, a larger reserve raises it at once.'}
        {home.limits?.heldBack ? ' A recent deal did not go through on your side, so you are at the first level for now.' : ''}
      </p>
    </section>
  );
}
