import { HERO, OWN_DESK, withTerms } from '../../../content/site.ts';
import { appOrigin, onboardingHref } from '../../../server/site.ts';
import { Halo } from './Halo.tsx';
import { ArrowIcon, PointIcon } from './icons.tsx';
import { QuoteModule } from './QuoteModule.tsx';
import { RobotStage } from './robot/RobotStage.tsx';
import { BhaiTag } from '../../../components/Bhai.tsx';
import { Island } from '../../../components/Island.tsx';
import { ImpsMark, TronMark, UpiMark } from '../../../components/PayMarks.tsx';
import { optic } from '../../../components/optical.ts';
import { Crest } from '../../(client)/_play/Crest.tsx';
import { KITS } from '../../(client)/_play/kits.ts';
import { type Match, matchOn } from '../../(client)/_play/match.ts';
import { prizeAhead } from '@inrp2p/robot/prize';
import { dayLabel, dayOf } from '@inrp2p/robot/super-over';
import { Fireworks } from './match/Fireworks.tsx';
import { type CardMatch, GameCard } from './match/GameCard.tsx';
import { Ground } from './match/Ground.tsx';
import { MatchBoard } from './match/MatchBoard.tsx';
import matchStyles from './match/match.module.css';
import styles from './hero.module.css';

/**
 * The home page's first screen: what this is, the one thing to do here, and the desk's assistant between them.
 *
 * Rendered on the server. Two islands hydrate inside it — the quote module and the robot's stage — and they talk
 * only through `robot/cues.ts`. The words, the headline and the module all work before either island loads and
 * whether or not the robot ever does.
 *
 * Under the module, SuperCricket's card (ADR 0050). On India's match days (`match`) the hero is the ground at dusk:
 * night overhead, the mark's sun setting behind the stands, floodlights over Bhai's shoulders, a screen over his head
 * naming the match, Bhai in India's kit, fireworks once as he raises the bat, and the card offers India and its rival
 * and the day's prize.
 */
export function Hero({ match = null, serverNow = Date.now() }: { match?: Match | null; serverNow?: number } = {}) {
  const { eyebrow, headline, lede, points, rails, quote } = HERO;
  const rival = match ? KITS[match.rival] : null;
  const card: CardMatch | null =
    match && rival
      ? {
          // The match itself is on the ground's screen; the card says what playing it is worth.
          eyebrow: match.prize ? `Free to play · top ${match.prize.places} share ${match.prize.usdt} USDT` : 'Match day · free to play',
          sides: [KITS.india, rival].map((kit) => ({ id: kit.id, name: kit.name, crest: <Crest kit={kit} className={matchStyles.sideCrest} /> })),
        }
      : null;
  // In the week before a prize day the everyday card says it is coming (ADR 0050).
  const ahead = match ? null : prizeAhead(dayOf(serverNow));
  const aheadMatch = ahead ? matchOn(ahead.day) : null;
  const soon = ahead ? `${dayLabel(ahead.day)}${aheadMatch ? ` · IND v ${KITS[aheadMatch.rival].short}` : ''} · ${ahead.usdt} USDT` : null;
  return (
    <section className={styles.hero} aria-labelledby="hero-title" data-robot-scope="" data-match={match ? '' : undefined}>
      <div className={styles.frame}>
        <div className={styles.copy}>
          {/* The second door, for traders: what their USDT earns here, further down this page. */}
          <a className={styles.announce} href="#own-desk">
            <span className={styles.announceTag}>{OWN_DESK.announce.tag}</span>
            <span className={styles.announceText}>{withTerms(OWN_DESK.announce.text)}</span>
            <ArrowIcon className={styles.announceArrow} />
          </a>
          <p className={styles.eyebrow}>{eyebrow}</p>
          <h1 id="hero-title" className={styles.title} data-optic={optic(headline.lead)}>
            <span className={styles.line}>{headline.lead}</span>{' '}
            <span className={styles.line}>
              <span className={styles.accent}>{headline.accent}</span> {headline.tail}
            </span>
          </h1>
          <p className={styles.lede}>{lede}</p>
        </div>

        <div className={styles.points}>
          <ul className={styles.pointList}>
            {points.map((p) => (
              <li key={p.label} className={styles.point}>
                <PointIcon name={p.icon} className={styles.pointIcon} />
                <span>{p.label}</span>
              </li>
            ))}
          </ul>
          {/* The ways the money moves, by the marks a visitor knows from their own bank's app. */}
          <p className={styles.rails}>
            <span className={styles.railsGroup}>
              <span className={styles.railsLabel}>{rails.rupees}</span>
              <UpiMark className={styles.railMark} />
              <span className="ix-visually-hidden">UPI, </span>
              <ImpsMark className={styles.railMark} />
              <span className="ix-visually-hidden">IMPS, </span>
              <span className={styles.railWord}>NEFT</span>
              <span className={styles.railWord}>RTGS</span>
            </span>
            <span className={styles.railsGroup}>
              <span className={styles.railsLabel}>{rails.usdt}</span>
              <TronMark size={16} />
              <span className={styles.railWord}>TRON</span>
            </span>
          </p>
        </div>

        {match && rival ? (
          <div className={styles.board}>
            <MatchBoard sides={`${KITS.india.short} v ${rival.short}`} line={match.name} />
          </div>
        ) : null}

        <div className={styles.stage} aria-hidden="true">
          {/* The robot stands in front of the mark's own orange; its visor answers the visitor (robot/director.ts). On
              a match day, in front of the ground, in India's kit. */}
          <Halo />
          {match && rival ? (
            <>
              <Island>
                <Fireworks colours={[KITS.india.secondary, rival.secondary, '#ffffff', '#9cc0ff', '#ffd27a']} />
              </Island>
              <Ground home={KITS.india} away={rival} />
            </>
          ) : null}
          <Island>
            <RobotStage kit={match ? 'india' : undefined} />
          </Island>
          {/* His name, hung from his antenna like a pennant: the same Bhai as in the workspace and on Telegram. */}
          <BhaiTag className={styles.tag} note="escrow robot" />
        </div>

        <div className={styles.quote}>
          {/* If the converter's script fails, the page's one action is still here, as a plain link. */}
          <Island
            fallback={
              <a className={styles.plainCta} href={`${appOrigin()}/exchange`}>
                {quote.cta}
                <ArrowIcon />
              </a>
            }
          >
            <QuoteModule appOrigin={appOrigin()} onboarding={onboardingHref()} copy={quote} />
          </Island>
          <div className={styles.game}>
            <Island>
              {/* Signing in from the game here goes by the game's page on the app's host, which takes the innings played
                  here along (`carryHref`) and opens the sign-in. */}
              <GameCard match={card} soon={soon} serverNow={serverNow} signIn={`${appOrigin()}/supercricket`} />
            </Island>
          </div>
        </div>
      </div>
    </section>
  );
}
