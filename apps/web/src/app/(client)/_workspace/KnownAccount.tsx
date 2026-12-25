'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import w from '../../../components/window/window.module.css';
import type { OpenWords } from '../../../content/window/open-account.ts';
import { Sheet } from './Sheet.tsx';

/** What the sheet asks is fetched where the line is, and only somebody Telegram brought is shown it: no other visit carries it. */
const load = () => import('./AddEmail.tsx').then((m) => m.AddEmail);
const AddEmail = dynamic(load, { ssr: false });

/**
 * "I already have an account by email", for somebody Telegram brought who has nothing here yet. If an email opened them
 * an account before, on another phone say, this is the one moment the two can become one: while this one is still empty
 * (ADR 0026 §4). `next` is where the sign-in after that takes them.
 *
 * Its sheet has a form of its own, and what is sent there bubbles to whatever holds this line: it never stands in a form.
 */
export function KnownAccount({ eyebrow, words: x, next }: { eyebrow: string; words: OpenWords['known']; next?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // On its way as soon as the line is on the page, so that the sheet opens with its question in it.
  useEffect(() => void load().catch(() => {}), []);
  return (
    <>
      <button type="button" className={w.text} onClick={() => setOpen(true)}>
        {x.key}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} eyebrow={eyebrow} title={x.title} description={x.body}>
        <AddEmail
          intro={false}
          {...(next ? { next } : {})}
          onDone={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      </Sheet>
    </>
  );
}
