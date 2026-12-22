'use client';

import { useSyncExternalStore } from 'react';
import { APP_WORDS } from '../../../content/window/app.ts';
import type { Lang } from '../../../i18n/lang.ts';

/** Chrome's offer to install, held until the person asks for it (not yet in the DOM's own types). */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * ADR 0035: the offer is made once per page load, often before the workspace has hydrated, so it is caught when this
 * module loads, not when the menu mounts, and kept for whichever menu asks. Chrome still shows its own banner: this only
 * keeps a way to install within reach after that banner has gone. Once the app is in Google Play, Chrome's offer is
 * the Play app, and this same item installs that.
 */
let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    offer = e as InstallPrompt;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    changed();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function PhoneIcon({ className }: { className?: string | undefined }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="6.5" y="2.75" width="11" height="18.5" rx="2.5" />
      <path d="M12 7.5v6.5m-2.75-2.75L12 14l2.75-2.75M10.5 18.25h3" />
    </svg>
  );
}

/** "Install the app", a row of the account menu — there only where the browser can install it and has not yet. */
export function InstallApp({ lang = 'en', className, iconClassName, labelClassName, onDone }: {
  lang?: Lang;
  className?: string | undefined;
  iconClassName?: string | undefined;
  labelClassName?: string | undefined;
  onDone?: () => void;
}) {
  const available = useSyncExternalStore(subscribe, () => offer !== null, () => false);
  if (!available) return null;
  const install = async () => {
    const held = offer;
    if (!held) return;
    offer = null;
    changed();
    onDone?.();
    await held.prompt();
  };
  return (
    <li>
      <button type="button" className={className} onClick={() => void install()} data-testid="install-app">
        <PhoneIcon className={iconClassName} />
        <span className={labelClassName}>{APP_WORDS[lang].install}</span>
      </button>
    </li>
  );
}
