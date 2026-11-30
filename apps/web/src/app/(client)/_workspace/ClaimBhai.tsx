'use client';

import { useEffect, useRef } from 'react';
import { claimBhaiAction } from '../../../server/actions/bhai.ts';

/** Bring a bhai (ADR 0039): once the person has an account, the invite link they arrived through is claimed — quietly, once. */
export function ClaimBhai() {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void claimBhaiAction().catch(() => undefined);
  }, []);
  return null;
}
