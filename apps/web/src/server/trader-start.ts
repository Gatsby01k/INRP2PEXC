import { programmeStartsOpen } from '@inrp2p/traders';
import { getRuntime } from './runtime.ts';

/**
 * Whether the trader programme lets a new trader start with no Security Reserve (ADR 0040), for the public page
 * `inrp2p.com/traders`, which says "no deposit to start" only while that is true.
 *
 * The answer is the programme's own, read from the database and kept for a minute: the page is a campaign's landing and
 * must not read the programme on every hit. A read that fails says "a reserve is asked for" — the page then promises
 * nothing it could not keep, and the application itself says what applies.
 */
const KEEP_MS = 60_000;
let kept: { readonly at: number; readonly open: boolean } | null = null;

export async function traderStartIsOpen(): Promise<boolean> {
  const now = Date.now();
  if (kept && now - kept.at < KEEP_MS) return kept.open;
  let open: boolean;
  try {
    open = await programmeStartsOpen(getRuntime().appDb);
  } catch {
    // Kept as "not open" for the same minute, so a database that is away is not asked on every page view.
    open = false;
  }
  kept = { at: now, open };
  return open;
}
