'use client';

import f from './front.module.css';

/**
 * The shutter's own switch: up, the window takes new orders; down, it takes none, and nothing already started is touched.
 * No sound either way.
 */
export function ShutterSwitch({ on, label, up = 'Open', down = 'Closed', disabled = false, why, onToggle }: { on: boolean; label: string; up?: string; down?: string; disabled?: boolean; why?: string | undefined; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={f.switch} disabled={disabled} title={why} onClick={onToggle}>
      <span>{on ? up : down}</span>
      <i aria-hidden="true" />
    </button>
  );
}
