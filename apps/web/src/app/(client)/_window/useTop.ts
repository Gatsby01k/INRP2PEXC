'use client';

import { useEffect, useRef } from 'react';

/**
 * A new slip is read from its top. `of` is the number of the slip on the page: when another takes its place while the
 * person is down the page — a price came, a deal opened — the page goes back up to it. The slip the page was drawn with
 * moves nothing, and neither does taking a slip away.
 */
export function useTop(of: string | null): void {
  const seen = useRef(of);
  useEffect(() => {
    if (of === seen.current) return;
    seen.current = of;
    if (of !== null && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [of]);
}
