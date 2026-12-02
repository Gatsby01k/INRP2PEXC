import { getImageProps } from 'next/image';
import { CLOSING, ONBOARDING, OWN_ACCOUNTS, SOCIAL, TRADER_ENTRY, withTerms } from '../../../../content/site.ts';
import { appOrigin, onboardingHref, siteContacts } from '../../../../server/site.ts';
import { ArrowIcon, NetworkIcon } from '../icons.tsx';
import wave from '../robot/stills/robot-wave.webp';
import { ClosingVisor } from './ClosingVisor.tsx';
import { Scout } from '../../../../components/FieldDepth.tsx';
import styles from './closing.module.css';
import { optic } from '../../../../components/optical.ts';

/**
 * The page's last word, on the mark's orange: one call to action for a client, the robot waving beside it, and under
 * them the two ways in for someone who is not a client yet — opening an account, or applying as a trader — and every
 * account INRP2P runs: its two Telegram channels and the CEO, its YouTube channel and Bhai's, and its LinkedIn page.
 * No second pair of Buy and Sell buttons: the direction is chosen in the request itself.
 */
export function Closing() {
  const { heading, body, cta, newClient } = CLOSING;
  const { desk } = siteContacts();
  const onboarding = onboardingHref();
  const { props: robot } = getImageProps({ src: wave, alt: '', width: 460, height: 460, sizes: '(max-width: 979px) 260px, 460px' });
  return (
    <section className={styles.closing} aria-labelledby="closing-title" data-field="">
      {/* The room's dotted orbits, turning slowly behind the robot: light and texture, never the mark itself. */}
      <svg className={styles.mark} viewBox="0 0 1400 1400" fill="none" aria-hidden="true" focusable="false">
        <g stroke="currentColor" strokeLinecap="round" strokeWidth="2">
          <circle cx="700" cy="700" r="380" strokeDasharray="2 13" />
          <circle cx="700" cy="700" r="520" strokeDasharray="2 17" opacity="0.75" />
          <circle cx="700" cy="700" r="660" strokeDasharray="2 22" opacity="0.5" />
        </g>
        <circle cx="431.3" cy="968.7" r="7" fill="currentColor" />
        <circle cx="1067.7" cy="332.3" r="6" fill="currentColor" opacity="0.8" />
        <circle cx="233.3" cy="233.3" r="6" fill="currentColor" opacity="0.7" />
      </svg>
      {/* The mark's node on the inner orbit, turning to whoever is looking (components/FieldDepth.tsx). */}
      <span className={styles.orbit} aria-hidden="true">
        <Scout className={styles.scout} rest={-150} />
      </span>
      <div className={styles.inner}>
        <div className={styles.main}>
          <h2 id="closing-title" className={styles.title} data-optic={optic(heading)}>
            {heading}
          </h2>
          <p className={styles.body}>{body}</p>
          <a className={styles.cta} href={`${appOrigin()}${cta.appPath}`} data-closing-cta="">
            <span className={styles.ctaSheen} aria-hidden="true" />
            {cta.label}
            <ArrowIcon className={styles.ctaArrow} />
          </a>
        </div>
        {/* The robot waves goodbye, and its visor says whose move it is now — the workspace's own words for it — or
            shows hearts while the visitor is on the call to action (ClosingVisor.tsx). */}
        <div className={styles.robot} aria-hidden="true">
          <img {...robot} className={styles.robotImg} loading="lazy" decoding="async" />
          <span className={styles.visor}>
            <ClosingVisor text={`${CLOSING.robot} →`} />
          </span>
        </div>
        <div className={styles.ways}>
          <div className={styles.way}>
            <h3 className={styles.wayTitle}>{newClient.title}</h3>
            <p className={styles.wayBody}>{newClient.body}</p>
            <a className={styles.contact} href={onboarding}>
              <span className={styles.contactLabel}>{ONBOARDING.label}</span>
              <span className={styles.contactAddress}>{desk ? `Questions first? ${desk}` : 'With your work email'}</span>
            </a>
          </div>
          <div className={styles.way}>
            <h3 className={styles.wayTitle}>{withTerms(TRADER_ENTRY.title)}</h3>
            <p className={styles.wayBody}>{withTerms(TRADER_ENTRY.body)}</p>
            <a className={styles.contact} href={`${appOrigin()}${TRADER_ENTRY.appPath}`}>
              <span className={styles.contactLabel}>{TRADER_ENTRY.label}</span>
            </a>
          </div>
        </div>
        <nav className={styles.follow} aria-label={SOCIAL.title}>
          <p className={styles.followTitle}>{SOCIAL.title}</p>
          <ul className={styles.followList}>
            {OWN_ACCOUNTS.map((a) => (
              <li key={a.url}>
                <a className={styles.followLink} href={a.url} target="_blank" rel="noopener noreferrer">
                  <span className={styles.followIcon}>
                    <NetworkIcon network={a.network} label={a.label} />
                  </span>
                  <span className={styles.followText}>
                    <span className={styles.followLabel}>{a.label}</span>
                    <span className={styles.followHandle}>{a.handle}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
