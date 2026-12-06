import styles from './match.module.css';

/** The two sides' colours, as the stands wear them. */
export interface Stands {
  readonly home: { readonly primary: string; readonly secondary: string };
  readonly away: { readonly primary: string; readonly secondary: string };
}

/** A bank of floodlights: a dark head with six lamps, on its tower. */
function Bank({ x, y }: { x: number; y: number }) {
  return (
    <g className={styles.bank}>
      <rect x={x + 3.4} y={y + 4} width="0.9" height="80" fill="#090b22" />
      <rect x={x} y={y} width="7.6" height="4.8" rx="0.7" fill="#090b22" />
      {[0, 1, 2].map((i) =>
        [0, 1].map((j) => <rect key={`${i}${j}`} className={styles.lamp} x={x + 0.7 + i * 2.2} y={y + 0.6 + j * 2} width="1.8" height="1.6" rx="0.3" />),
      )}
    </g>
  );
}

/**
 * The ground round Bhai on India's match days (ADR 0050), drawn in the robot's stage on the server: two banks of
 * floodlights over his shoulders and their light falling on the pitch, and the stands across the hero's foot, full in
 * both sides' colours, in front of the mark's sun as it sets. The lights switch on once as the page opens; then nothing
 * moves.
 */
export function Ground({ home, away }: Stands) {
  const crowd = { '--home': home.primary, '--home-2': home.secondary, '--away': away.primary, '--away-2': away.secondary } as React.CSSProperties;
  return (
    <>
      <svg className={styles.lights} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="match-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff6dc" stopOpacity="0.5" />
            <stop offset="1" stopColor="#fff6dc" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className={styles.beam} d="M6 1.6 L12.6 1.6 L64 76 L28 76 Z" fill="url(#match-beam)" />
        <path className={`${styles.beam} ${styles.second}`} d="M78.4 -4.4 L85 -4.4 L72 76 L36 76 Z" fill="url(#match-beam)" />
        <Bank x={5.6} y={-2} />
        <g className={styles.second}>
          <Bank x={77.8} y={-8} />
        </g>
      </svg>
      <span className={styles.stands} style={crowd} />
    </>
  );
}
