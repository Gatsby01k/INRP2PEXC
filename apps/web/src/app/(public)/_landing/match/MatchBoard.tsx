import { LedSign } from '../led/LedSign.tsx';
import styles from './match.module.css';

/**
 * The ground's screen over Bhai's head on India's match days (ADR 0050): the two sides in the robot's LEDs — "IND v SL"
 * — and the match under them. It switches on column by column once, as the page opens. Decorative: the card beside the
 * converter says the same in words.
 */
export function MatchBoard({ sides, line }: { sides: string; line: string }) {
  return (
    <div className={styles.board} aria-hidden="true">
      <LedSign text={sides} id="match-board" className={styles.boardSign} />
      <p className={styles.boardLine}>{line}</p>
    </div>
  );
}
