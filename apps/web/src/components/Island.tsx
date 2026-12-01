'use client';

import { Component, type ReactNode } from 'react';

/**
 * A part of a page that may fail without taking the page with it.
 *
 * The public pages are server markup with a few islands of script in them — the converter, the robot, the market's
 * figures. Without a boundary, one of them throwing while it draws (a script the browser could not fetch after a
 * release, a canvas the device refused, storage that is switched off) is caught by nothing nearer than the page's last
 * line, and the visitor gets the error page in place of everything. Here the failure stops at the island: it is
 * replaced by `fallback` — the same thing without its script, where there is one, or nothing — and the rest of the page
 * stays exactly as it was. React reports what was caught to the console itself.
 */
export class Island extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
