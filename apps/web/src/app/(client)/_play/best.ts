/**
 * A batter's best score, kept in this browser. The game writes it; the way in to the game shows it — so it is a small
 * store the two share (`useSyncExternalStore`), read from storage once and from memory after that.
 */

const KEY = 'inrp2p.superover.best';

let known: number | null = null;
const listeners = new Set<() => void>();

function read(): number {
  if (known !== null) return known;
  let kept = 0;
  try {
    const n = Number(window.localStorage.getItem(KEY));
    if (Number.isInteger(n) && n > 0) kept = n;
  } catch {
    // Storage refused (a private window): the best is this visit's.
  }
  known = kept;
  return kept;
}

export const bestScore = {
  read,
  /** Before the browser is asked: nothing yet, the same as the server drew. */
  server: (): number => 0,
  /** Kept only when it beats what is there. */
  save(runs: number): void {
    if (!Number.isInteger(runs) || runs <= read()) return;
    known = runs;
    try {
      window.localStorage.setItem(KEY, String(runs));
    } catch {
      // Not kept past this visit, which is harmless.
    }
    for (const tell of listeners) tell();
  },
  subscribe(tell: () => void): () => void {
    listeners.add(tell);
    return () => {
      listeners.delete(tell);
    };
  },
};
