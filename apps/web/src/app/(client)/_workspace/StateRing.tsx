import styles from './state-ring.module.css';

/**
 * What a deal is doing, as one small printed mark beside its word:
 *
 * - `turn`: a full dot — it is waiting for you;
 * - `wait`: an open ring — it is waiting for the other side;
 * - `check`: a ring half filled — someone is checking;
 * - `lock`: a lock — held in escrow, nothing moves;
 * - `done`: the ink tick;
 * - `hold`: two bars — paused; `off`: a cross — over;
 * - `live`: a lit dot — a desk or a price that is on.
 *
 * Decorative: the word beside it says the same thing. It takes the text colour, or `--ring` where a tag sets one.
 */
export type RingState = 'turn' | 'wait' | 'check' | 'lock' | 'done' | 'hold' | 'off' | 'live';

export function StateRing({ state, className }: { state: RingState; className?: string | undefined }) {
  return (
    <svg className={`${styles.ring} ${className ?? ''}`} data-state={state} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {state === 'turn' || state === 'live' ? (
        <circle className={styles.full} cx="10" cy="10" r="6" />
      ) : state === 'wait' ? (
        <circle className={styles.line} cx="10" cy="10" r="6.4" />
      ) : state === 'check' ? (
        <>
          <circle className={styles.line} cx="10" cy="10" r="6.4" />
          <path className={styles.full} d="M10 4.6a5.4 5.4 0 0 1 0 10.8z" />
        </>
      ) : state === 'lock' ? (
        <>
          <rect className={styles.full} x="3.4" y="8.4" width="13.2" height="9" rx="2.2" />
          <path className={styles.line} d="M6.4 8.4V6.6a3.6 3.6 0 0 1 7.2 0v1.8" />
        </>
      ) : state === 'done' ? (
        <path className={styles.line} d="M3.6 10.8l4.4 4.4 8.6-10" />
      ) : state === 'hold' ? (
        <path className={styles.line} d="M6.6 4.4v11.2M13.4 4.4v11.2" />
      ) : (
        <path className={styles.line} d="M5 5l10 10M15 5L5 15" />
      )}
    </svg>
  );
}
