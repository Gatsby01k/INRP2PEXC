/**
 * Keeps the web app on Vercel warm (ADR 0021 §8).
 *
 * On the Hobby plan an idle function instance is stopped after a few minutes and none is kept warm, so the first person
 * after a quiet spell waits while processes start: the proxy, then the function that answers — production on 2026-12-02,
 * the home page's first byte in 3.2 s cold and 0.4 s warm. Pages and route handlers are two functions of their own, so a
 * request to one does not warm the other. The worker runs all the time, in the functions' region (us-east-1, Vercel's
 * `iad1`), so every few minutes it asks each function, through the proxy, for an answer that reads no database and
 * records nothing (`siteWarmFromEnv` names them).
 *
 * A plain timer, not a queue job: it writes nothing to the database. It says nothing while the site answers. A failure is
 * said when it starts, about once an hour while it lasts, and when it ends; it never stops the worker.
 */
export interface SiteWarm {
  /** Stops the timer and abandons a request in flight. */
  close(): void;
}

/** How the site's request log tells these requests from visitors'. */
export const SITE_WARM_USER_AGENT = 'inrp2p-worker (site warm)';

export function keepSiteWarm(opts: {
  readonly urls: readonly string[];
  readonly intervalMs: number;
  /** One request's limit. A cold start takes about 3 s. */
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
  readonly log?: (line: string) => void;
}): SiteWarm {
  const get = opts.fetch ?? fetch;
  const log = opts.log ?? ((line: string) => console.warn(line));
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const sayEvery = Math.max(1, Math.round(3_600_000 / opts.intervalMs));
  const failures = new Map<string, number>();
  let inFlight: AbortController | null = null;
  let busy = false;
  let closed = false;

  /** Null when the address answered 200, otherwise what went wrong. */
  const ask = async (url: string): Promise<string | null> => {
    const controller = new AbortController();
    inFlight = controller;
    const limit = setTimeout(() => controller.abort(), timeoutMs);
    try {
      // A redirect is not followed: an address that redirects (as www does) never reaches the function.
      const res = await get(url, { redirect: 'manual', signal: controller.signal, headers: { 'user-agent': SITE_WARM_USER_AGENT } });
      await res.body?.cancel().catch(() => {});
      return res.status === 200 ? null : `answered ${res.status}`;
    } catch (e) {
      if (controller.signal.aborted) return `gave no answer within ${timeoutMs / 1000} s`;
      const cause = e instanceof Error && e.cause instanceof Error ? ((e.cause as NodeJS.ErrnoException).code ?? e.cause.message) : null;
      return `could not be reached: ${e instanceof Error ? e.message : String(e)}${cause ? ` (${cause})` : ''}`;
    } finally {
      clearTimeout(limit);
      inFlight = null;
    }
  };

  // One request at a time, the addresses in order, and never two rounds at once.
  const round = async (): Promise<void> => {
    if (busy || closed) return;
    busy = true;
    try {
      for (const url of opts.urls) {
        const problem = await ask(url);
        if (closed) return;
        const before = failures.get(url) ?? 0;
        if (problem === null) {
          if (before > 0) log(`site warm: ${url} answers again, after ${before} failed ${before === 1 ? 'request' : 'requests'}`);
          failures.delete(url);
        } else {
          failures.set(url, before + 1);
          if (before % sayEvery === 0) log(`site warm: ${url} ${problem}${before > 0 ? ` (${before + 1} in a row)` : ''}`);
        }
      }
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void round(), opts.intervalMs);
  timer.unref?.();
  // The first round at once: a worker just deployed says within seconds whether it reaches the site.
  void round();
  return {
    close: () => {
      closed = true;
      clearInterval(timer);
      inFlight?.abort();
    },
  };
}
