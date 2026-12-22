'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useDeal } from './deal.tsx';
import d from './deal.module.css';

async function put(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // A browser inside another app often refuses the clipboard; the old way still works there, inside the press itself.
    const box = document.createElement('textarea');
    box.value = value;
    box.setAttribute('readonly', '');
    box.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

/** Copies one value; `copied` stays true long enough to be read. */
export function useCopy(value: string, holdMs = 2200): { readonly copied: boolean; readonly copy: () => Promise<boolean> } {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    copied,
    copy: async () => {
      const ok = await put(value);
      if (!ok) return false;
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), holdMs);
      return true;
    },
  };
}

export function CopyIcon({ done, size = 24 }: { done: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {done ? (
        <path d="M4 13c1.8 1.3 3.1 3 4 4.8C10.5 12.5 14.5 7.5 20.5 4.5" />
      ) : (
        <>
          <rect x="8.5" y="8.5" width="12" height="12" rx="2.6" />
          <path d="M15.5 8.5V6.1a2.6 2.6 0 0 0-2.6-2.6H6.1a2.6 2.6 0 0 0-2.6 2.6v6.8a2.6 2.6 0 0 0 2.6 2.6h2.4" />
        </>
      )}
    </svg>
  );
}

/** The square beside a figure that copies it exactly, without its commas. */
export function CopyTile({ value, label }: { value: string; label: string }) {
  const { x } = useDeal();
  const { copied, copy } = useCopy(value);
  return (
    <button type="button" className={d.tile} data-on={copied || undefined} onClick={() => void copy()} title={copied ? x.copied : label}>
      <CopyIcon done={copied} size={26} />
      <span className="ix-visually-hidden" aria-live="polite">
        {copied ? x.copied : label}
      </span>
    </button>
  );
}

/** A value that is copied by pressing on it, its little sign beside it. */
export function CopyValue({ value, label, children }: { value: string; label: string; children: ReactNode }) {
  const { x } = useDeal();
  const { copied, copy } = useCopy(value);
  return (
    <button type="button" className={d.value} data-on={copied || undefined} onClick={() => void copy()}>
      <span>{children}</span>
      <CopyIcon done={copied} size={20} />
      <span className="ix-visually-hidden" aria-live="polite">
        {copied ? x.copied : `${x.copy}: ${label}`}
      </span>
    </button>
  );
}
