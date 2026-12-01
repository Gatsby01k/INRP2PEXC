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
import styles from './hero.module.css';

/**
 * The home page's first screen: what this is, the one thing to do here, and the desk's assistant between them.
 *
 * Rendered on the server. Two islands hydrate inside it — the quote module and the robot's stage — and they talk
 * only through `robot/cues.ts`. The words, the headline and the module all work before either island loads and
 * whether or not the robot ever does.
 */
export function Hero() {
  const { eyebrow, headline, lede, points, rails, quote } = HERO;
  return (
    <section className={styles.hero} aria-labelledby="hero-title" data-robot-scope="">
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

        <div className={styles.stage} aria-hidden="true">
          {/* The robot stands in front of the mark's own orange; its visor answers the visitor (robot/director.ts). */}
          <Halo />
          <Island>
            <RobotStage />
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
        </div>
      </div>
    </section>
  );
}
