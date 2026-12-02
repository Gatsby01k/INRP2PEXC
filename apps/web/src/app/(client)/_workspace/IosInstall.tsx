'use client';

import { useState } from 'react';
import { useIosBrowser } from '../../../components/AppRuntime.tsx';
import { PhoneIcon } from './InstallApp.tsx';
import { Sheet } from './Sheet.tsx';
import styles from './ios-install.module.css';

type Glyph = { className?: string | undefined };

/** Safari's Share: a box with an arrow out of its top. */
function ShareGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3.5v11M8.3 7.2 12 3.5l3.7 3.7M8 10.5H6.8a1.8 1.8 0 0 0-1.8 1.8v6.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-6.4a1.8 1.8 0 0 0-1.8-1.8H16" />
    </svg>
  );
}

/** "Add to Home Screen": a rounded square with a plus. */
function AddGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}

/** The app's tile on the home screen: the mark's orange, a dot of the mark. */
function TileGlyph({ className }: Glyph) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="currentColor" />
      <circle cx="12" cy="12" r="3.2" fill="#fff" />
    </svg>
  );
}

const STEPS = [
  { Glyph: ShareGlyph, text: 'Tap Share in Safari. On iOS 26 it is under •••' },
  { Glyph: AddGlyph, text: 'Choose Add to Home Screen' },
  { Glyph: TileGlyph, text: 'Tap Add. INRP2P opens from its own icon, full screen' },
];

/**
 * How the workspace gets onto an iPhone: Safari adds it to the home screen (ADR 0035 §2.8), where it opens full-screen
 * from its own icon, with its own launch screen — and where, and only where, an iPhone lets it send notifications.
 */
export function IosInstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="dialog"
      eyebrow="The app"
      title="INRP2P on your iPhone"
      description="On your Home Screen it opens in one tap, full screen, and tells you the moment your deal moves."
    >
      <ol className={styles.steps}>
        {STEPS.map(({ Glyph, text }, i) => (
          <li key={text} className={styles.step}>
            <span className={styles.stepGlyph} data-tile={i === STEPS.length - 1 || undefined}>
              <Glyph className={styles.glyph} />
            </span>
            {text}
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

/** "Add to Home Screen", a row of the account menu — there only on an iPhone or iPad in its browser. */
export function IosInstallRow({ className, iconClassName, labelClassName, onOpen }: {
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
        <span className={labelClassName}>Add to Home Screen</span>
      </button>
      <IosInstallSheet open={open} onClose={() => setOpen(false)} />
    </li>
  );
}
