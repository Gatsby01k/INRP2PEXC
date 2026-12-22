'use client';

import { useState } from 'react';
import { useIosBrowser } from '../../../components/AppRuntime.tsx';
import { APP_WORDS } from '../../../content/window/app.ts';
import type { Lang } from '../../../i18n/lang.ts';
import { PhoneIcon } from './InstallApp.tsx';
import { Sheet } from './Sheet.tsx';
import styles from './ios-install.module.css';

/** Safari's Share: a box with an arrow out of its top. */
function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3.5v11M8.3 7.2 12 3.5l3.7 3.7M8 10.5H6.8a1.8 1.8 0 0 0-1.8 1.8v6.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-6.4a1.8 1.8 0 0 0-1.8-1.8H16" />
    </svg>
  );
}

/** "Add to Home Screen": a rounded square with a plus. */
function AddGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

/** The app's own icon, the very file the phone puts on its home screen. */
function TileGlyph() {
  return <img src="/apple-icon.png" alt="" width={46} height={46} />;
}

const GLYPHS = [ShareGlyph, AddGlyph, TileGlyph];

/**
 * How the workspace gets onto an iPhone: Safari adds it to the home screen (ADR 0035 §2.8), where it opens full-screen
 * from its own icon, with its own launch screen — and where, and only where, an iPhone lets it send notifications.
 */
export function IosInstallSheet({ open, onClose, lang = 'en' }: { open: boolean; onClose: () => void; lang?: Lang }) {
  const x = APP_WORDS[lang].iphone;
  return (
    <Sheet open={open} onClose={onClose} variant="dialog" eyebrow={x.eyebrow} title={x.title} description={x.body}>
      <ol className={styles.steps}>
        {GLYPHS.map((Glyph, i) => (
          <li key={x.steps[i]}>
            <Glyph />
            {x.steps[i]}
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/** "Add to Home Screen", a row of the account menu — there only on an iPhone or iPad in its browser. */
export function IosInstallRow({ lang = 'en', className, iconClassName, labelClassName, onOpen }: {
  lang?: Lang;
  className?: string | undefined;
  iconClassName?: string | undefined;
  labelClassName?: string | undefined;
  onOpen?: () => void;
}) {
  const ios = useIosBrowser();
  const [open, setOpen] = useState(false);
  if (!ios) return null;
  return (
    <li>
      <button
        type="button"
        className={className}
        onClick={() => {
          setOpen(true);
          onOpen?.();
        }}
        data-testid="install-ios"
      >
        <PhoneIcon className={iconClassName} />
        <span className={labelClassName}>{APP_WORDS[lang].home}</span>
      </button>
      <IosInstallSheet open={open} onClose={() => setOpen(false)} lang={lang} />
    </li>
  );
}
