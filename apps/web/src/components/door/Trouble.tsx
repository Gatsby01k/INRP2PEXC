import type { ReactNode } from 'react';
import a from './ask.module.css';

/** What went wrong, in red ink under what it is about, and said at once to whoever cannot see it. */
export function Trouble({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className={a.trouble} role="alert">
      {children}
    </p>
  );
}
