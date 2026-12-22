'use client';

import type { ComponentProps, ReactNode } from 'react';
import { ArcLoader } from '@inrp2p/ui';
import w from '../../../components/window/window.module.css';
import b from './board.module.css';

/** A key of the window. While its command runs it shows so in place of its words, and takes no second press. */
export function Key({ tone, size, busy = false, busyLabel, children, className, disabled, ...rest }: ComponentProps<'button'> & { tone?: 'black' | 'paper' | undefined; size?: 'md' | 'sm' | undefined; busy?: boolean; busyLabel?: string; children: ReactNode }) {
  return (
    <button type="button" {...rest} className={`${w.key} ${className ?? ''}`} data-tone={tone} data-size={size} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? <ArcLoader size="sm" tone="inherit" label={busyLabel ?? ''} /> : null}
      {children}
    </button>
  );
}

/** The keys under a slip. `pair` sets them side by side. */
export function Keys({ children, pair = false }: { children: ReactNode; pair?: boolean }) {
  return (
    <div className={b.keys} data-pair={pair || undefined}>
      {children}
    </div>
  );
}

/** A question asked on the wall before something is closed or let go: what it does, yes, and staying as it was. */
export function Sure({ ask, yes, keep, busy, onYes, onKeep }: { ask: string; yes: string; keep: string; busy: boolean; onYes: () => void; onKeep: () => void }) {
  return (
    <div className={b.sure} role="group" aria-label={ask}>
      <p>{ask}</p>
      <div className={b.keys} data-pair="">
        <Key tone="paper" size="md" onClick={onYes} busy={busy} busyLabel={yes}>
          {yes}
        </Key>
        <Key tone="black" size="md" onClick={onKeep} disabled={busy}>
          {keep}
        </Key>
      </div>
    </div>
  );
}
