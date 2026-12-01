'use client';

import { useEffect, useState } from 'react';
import type { Direction } from '@inrp2p/kernel';
import { groupDigits } from '@inrp2p/ui/format';
import { MARKET_RATE_PATH } from '../../../server/surface.ts';

/** The market's USDT/INR reference as `/api/market-rate` gives it (ADR 0025): both directions, and the last day's line. */
export interface Market {
  readonly SELL_USDT: string | null;
  readonly BUY_USDT: string | null;
  readonly trail?: readonly string[];
  /** India's USDT premium over the dollar, in hundredths of a percent (`1236` is +12.36%); absent without a dollar. */
  readonly premium?: number | null;
}

/** How often the rate is asked for again while the page is looked at; the edge keeps it for a minute. */
const POLL_MS = 60_000;
/** How long one reading may take. A request that hangs on a bad connection is given up, and the next one tries again. */
const READ_TIMEOUT_MS = 8_000;

/**
 * One reading of the market for the whole page. The masthead's ticker, the converter and the drawings of the workspace
 * all show the same rate, so they share one request rather than each asking: the first island to subscribe starts it,
 * the page's HTML never waits for it, and a missing or stale rate simply leaves every reader with its words.
 */
let current: Market | null = null;
let started = false;
const listeners = new Set<(m: Market | null) => void>();

let reading = false;

async function read(): Promise<void> {
  // One at a time: coming back to the tab while a reading is under way does not start a second.
  if (reading || document.visibilityState !== 'visible') return;
  reading = true;
  const limit = new AbortController();
  const timer = window.setTimeout(() => limit.abort(), READ_TIMEOUT_MS);
  try {
    const res = await fetch(MARKET_RATE_PATH, { headers: { accept: 'application/json' }, signal: limit.signal });
    if (!res.ok) return;
    const next = (await res.json()) as Market;
    current = next.SELL_USDT || next.BUY_USDT ? next : null;
    for (const listener of listeners) listener(current);
  } catch {
    // A missed read keeps what is shown; the next one tries again.
  } finally {
    window.clearTimeout(timer);
    reading = false;
  }
}

function start(): void {
  if (started) return;
  started = true;
  void read();
  window.setInterval(() => void read(), POLL_MS);
  document.addEventListener('visibilitychange', () => void read());
}

/** The market as last read, outside React (the robot's display reads it); starts the reading if nothing has. */
export function marketNow(): Market | null {
  if (typeof window !== 'undefined') start();
  return current;
}

/** The market, once read; null until then and while the reference is too old to show. */
export function useMarket(): Market | null {
  const [market, setMarket] = useState<Market | null>(current);
  useEffect(() => {
    listeners.add(setMarket);
    start();
    setMarket(current);
    return () => {
      listeners.delete(setMarket);
    };
  }, []);
  return market;
}

/** The rate for one direction, or the other one when only it is known. */
export const rateFor = (m: Market | null, d: Direction): string | null => (m ? (m[d] ?? null) : null);

/** The market's mid — the two directions averaged — or the one there is. */
export function marketMid(m: Market | null): number | null {
  if (!m) return null;
  const s = m.SELL_USDT ? Number(m.SELL_USDT) : null;
  const b = m.BUY_USDT ? Number(m.BUY_USDT) : null;
  return s !== null && b !== null ? (s + b) / 2 : (s ?? b);
}

/**
 * The mid as every figure on the public site prints it — rupees to the paisa, `104.51` — so the masthead, the trader
 * page's board and the earnings card show one number, of one width, beside each other. (The reference itself can carry
 * four places; a masthead that grew from `104.51` to `104.5125` with the market pushed its last button off a phone.)
 */
export function midText(mid: number): string {
  const paise = Math.round(mid * 100);
  return `${groupDigits(String(Math.trunc(paise / 100)))}.${String(paise % 100).padStart(2, '0')}`;
}
