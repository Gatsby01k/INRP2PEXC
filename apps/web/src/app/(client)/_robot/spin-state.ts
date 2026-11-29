'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SpinState } from '@inrp2p/robot';

/** Every reader of Bhai Pot's state on the page, told when a spin changed it — the slot, the island, the robot's antenna. */
const listeners = new Set<() => void>();
let shared: { until: number; promise: Promise<SpinState | null> } | null = null;
/** Readers mounting together share one request; while spins are off, for ten minutes. */
const SHARE_MS = 3_000;
const OFF_MS = 600_000;

async function fetchState(tradeRef?: string): Promise<SpinState | null> {
  try {
    const res = await fetch(`/api/client/spin${tradeRef ? `?trade=${encodeURIComponent(tradeRef)}` : ''}`, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    return ((await res.json()) as { state: SpinState | null }).state;
  } catch {
    return null;
  }
}

/** A spin was played: every reader reads again. */
export function spinsChanged(): void {
  shared = null;
  for (const l of listeners) l();
}

/**
 * Bhai Pot's state for this person, read after the page has drawn and again when a spin is played. `tradeRef` asks too
 * whether that deal's spin is ready or what it paid; without it, readers share one request.
 */
export function useSpinState(tradeRef?: string): { state: SpinState | null; reload: () => void } {
  const [state, setState] = useState<SpinState | null>(null);
  const load = useCallback(() => {
    let p: Promise<SpinState | null>;
    if (tradeRef) p = fetchState(tradeRef);
    else {
      if (!shared || Date.now() > shared.until) {
        const entry = { until: Date.now() + SHARE_MS, promise: fetchState() };
        void entry.promise.then((st) => {
          if (!st?.enabled && Number.parseFloat(st?.due ?? '0') === 0) entry.until = Date.now() + OFF_MS;
        });
        shared = entry;
      }
      p = shared.promise;
    }
    void p.then(setState);
  }, [tradeRef]);
  useEffect(() => {
    load();
    listeners.add(load);
    return () => {
      listeners.delete(load);
    };
  }, [load]);
  return { state, reload: load };
}

/** Whether a spin waits for this person now. */
export const spinReady = (s: SpinState | null): boolean => Boolean(s?.enabled && (s.dealSpins > 0 || s.daily));
