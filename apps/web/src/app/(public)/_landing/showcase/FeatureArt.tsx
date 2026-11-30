import type { ShowcaseIcon } from '../../../../content/site.ts';
import { ImpsMark, TronMark, UpiMark } from '../../../../components/PayMarks.tsx';
import styles from './feature-art.module.css';

/**
 * What each of the workspace's features looks like in it, drawn small in the workspace's own materials — the robot's
 * black glass and LEDs, the ceramic sheet, the rails' own marks — rather than an icon in a tile. Decorative: the words
 * beside each say what it shows, and nothing here is a figure (a price exists only in a quote).
 */
export function FeatureArt({ kind }: { kind: ShowcaseIcon }) {
  switch (kind) {
    case 'rate':
      // The firm quote's own instruments: the visor ring running down, and the price's state on black glass.
      return (
        <span className={styles.art} data-kind="rate" aria-hidden="true">
          <span className={styles.ring}>
            <svg viewBox="0 0 64 64" focusable="false">
              <circle className={styles.ringTrack} cx="32" cy="32" r="26" />
              <circle className={styles.ringArc} cx="32" cy="32" r="26" pathLength="100" strokeDasharray="100" />
            </svg>
            <i />
          </span>
          <span className={styles.visor}>
            <i className={styles.led} />
            Firm · held for you
          </span>
        </span>
      );
    case 'chat':
      return (
        <span className={styles.art} data-kind="chat" aria-hidden="true">
          <span className={styles.bubble} data-from="them">
            Paid by IMPS, reference attached
          </span>
          <span className={styles.bubble} data-from="you">
            Checking my bank
          </span>
          <span className={styles.guard}>
            <i className={styles.led} />
            Bhai
          </span>
        </span>
      );
    case 'bank':
      return (
        <span className={styles.art} data-kind="bank" aria-hidden="true">
          <span className={styles.rail}>
            <UpiMark />
          </span>
          <span className={styles.rail}>
            <ImpsMark />
          </span>
          <span className={styles.rail} data-chain="">
            <TronMark size={14} />
            TRC20
          </span>
          <span className={styles.account}>
            <i />
            <b>•••• ••••</b>
            <em>Yours only</em>
          </span>
        </span>
      );
    case 'key':
      return (
        <span className={styles.art} data-kind="key" aria-hidden="true">
          <span className={styles.code}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} />
            ))}
          </span>
          <span className={styles.visor}>
            <svg viewBox="0 0 24 24" focusable="false">
              <path d="M21 4 3 11l5.5 2M21 4l-3 15-9.5-6M21 4 8.500 13m0 0v5.500l3-3.600" />
            </svg>
            or one tap in Telegram
          </span>
        </span>
      );
    case 'team':
      return (
        <span className={styles.art} data-kind="team" aria-hidden="true">
          <span className={styles.people}>
            <i data-tone="orange">M</i>
            <i data-tone="green">R</i>
            <i data-tone="ink">A</i>
          </span>
          <span className={styles.may}>
            May accept a price
            <span className={styles.switch} />
          </span>
        </span>
      );
    default:
      return (
        <span className={styles.art} data-kind="history" aria-hidden="true">
          <span className={styles.receipt}>
            <span className={styles.seal}>
              <svg viewBox="0 0 16 16" focusable="false">
                <path d="M3.500 8.400 6.600 11.400 12.500 4.800" />
              </svg>
            </span>
            <i />
            <i />
            <i />
          </span>
          <span className={styles.formats}>
            <b>PDF</b>
            <b>CSV</b>
            <b>JSON</b>
          </span>
        </span>
      );
  }
}
