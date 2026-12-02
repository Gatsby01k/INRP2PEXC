import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SITE_WARM_USER_AGENT, keepSiteWarm } from '../src/site-warm.ts';
import { SITE_WARM_INTERVAL_MS, describeSiteWarm, siteWarmFromEnv } from '../src/config.ts';

afterEach(() => {
  vi.useRealTimers();
});

const URLS = ['https://app.inrp2p.com/api/health/live', 'https://app.inrp2p.com/sign-in'];

/** A fetch that answers each address with a status, or never (until aborted), as `answer` says. */
function fakeFetch(answer: (url: string) => number | 'hang' | Error) {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const a = answer(String(input));
    if (a instanceof Error) throw a;
    if (a === 'hang') {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('This operation was aborted', 'AbortError')));
      });
    }
    return new Response(a === 200 ? '{"status":"live"}' : 'no', { status: a });
  });
}

describe('the worker keeping the site warm', () => {
  it('asks each function once a round, in order, through the proxy, and says nothing while they answer', async () => {
    vi.useFakeTimers();
    const get = fakeFetch(() => 200);
    const log = vi.fn();
    const warm = keepSiteWarm({ urls: URLS, intervalMs: 60_000, fetch: get, log });
    await vi.advanceTimersByTimeAsync(10);
    expect(get.mock.calls.map(([url]) => String(url))).toEqual(URLS);
    const init = get.mock.calls[0]![1]!;
    expect(init.redirect).toBe('manual');
    expect(new Headers(init.headers).get('user-agent')).toBe(SITE_WARM_USER_AGENT);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(get).toHaveBeenCalledTimes(8);
    expect(log).not.toHaveBeenCalled();
    warm.close();
  });

  it('says a failure when it starts, about once an hour while it lasts, and when it ends', async () => {
    vi.useFakeTimers();
    let down = true;
    const get = fakeFetch((url) => (url.endsWith('/sign-in') && down ? 503 : 200));
    const log = vi.fn();
    const warm = keepSiteWarm({ urls: URLS, intervalMs: 600_000, fetch: get, log });
    await vi.advanceTimersByTimeAsync(10);
    expect(log.mock.calls).toEqual([['site warm: https://app.inrp2p.com/sign-in answered 503']]);
    await vi.advanceTimersByTimeAsync(5 * 600_000);
    expect(log).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(log).toHaveBeenLastCalledWith('site warm: https://app.inrp2p.com/sign-in answered 503 (7 in a row)');
    down = false;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(log).toHaveBeenLastCalledWith('site warm: https://app.inrp2p.com/sign-in answers again, after 7 failed requests');
    expect(log).toHaveBeenCalledTimes(3);
    warm.close();
  });

  it('gives up on a request that hangs, and never runs two rounds at once', async () => {
    vi.useFakeTimers();
    const get = fakeFetch((url) => (url.endsWith('/api/health/live') ? 'hang' : 200));
    const log = vi.fn();
    const warm = keepSiteWarm({ urls: URLS, intervalMs: 60_000, timeoutMs: 90_000, fetch: get, log });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(log.mock.calls).toEqual([['site warm: https://app.inrp2p.com/api/health/live gave no answer within 90 s']]);
    expect(get).toHaveBeenCalledTimes(2);
    warm.close();
  });

  it('takes a redirect for a failure — www answers 308 before anything runs — and says why an address is unreachable', async () => {
    vi.useFakeTimers();
    const unreachable = new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND app.inrp2p.com'), { code: 'ENOTFOUND' }) });
    const get = fakeFetch((url) => (url.startsWith('https://www.') ? 308 : unreachable));
    const log = vi.fn();
    const warm = keepSiteWarm({ urls: ['https://www.inrp2p.com/api/health/live', 'https://app.inrp2p.com/sign-in'], intervalMs: 60_000, fetch: get, log });
    await vi.advanceTimersByTimeAsync(10);
    expect(log.mock.calls).toEqual([
      ['site warm: https://www.inrp2p.com/api/health/live answered 308'],
      ['site warm: https://app.inrp2p.com/sign-in could not be reached: fetch failed (ENOTFOUND)'],
    ]);
    warm.close();
  });

  it('stops when closed, abandoning the request in flight without a word', async () => {
    vi.useFakeTimers();
    const get = fakeFetch(() => 'hang');
    const log = vi.fn();
    const warm = keepSiteWarm({ urls: URLS, intervalMs: 60_000, fetch: get, log });
    await vi.advanceTimersByTimeAsync(10);
    const signal = get.mock.calls[0]![1]!.signal!;
    warm.close();
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(get).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });
});

describe('when the worker keeps the site warm', () => {
  const PRODUCTION = { INRP2P_ENV: 'production', CLIENT_BASE_URL: 'https://app.inrp2p.com' };

  it('in production, on the client host: its liveness route and its sign-in page — never `/` or a public page', () => {
    const setting = siteWarmFromEnv(PRODUCTION);
    expect(setting).toEqual({ on: true, urls: URLS, intervalMs: SITE_WARM_INTERVAL_MS });
    expect(describeSiteWarm(setting)).toBe(`site warm: every ${SITE_WARM_INTERVAL_MS / 1000} s, ${URLS.join(' and ')}`);
  });

  it('never outside production: tests, end-to-end and local runs send nothing', () => {
    for (const env of [{}, { CLIENT_BASE_URL: 'https://app.inrp2p.com', SITE_WARM_INTERVAL_MS: '60000' }, { INRP2P_ENV: 'development', CLIENT_BASE_URL: 'https://app.inrp2p.com' }]) {
      expect(siteWarmFromEnv(env)).toEqual({ on: false, reason: 'not production' });
    }
    expect(describeSiteWarm(siteWarmFromEnv({}))).toBe('site warm: off — not production');
  });

  it('never towards a host that is not public: the image checks’ example host, a local one, plain http', () => {
    for (const base of ['https://app.inrp2p.example', 'https://app.inrp2p.test', 'http://app.inrp2p.com', 'https://localhost:3000', 'https://127.0.0.1', 'https://[::1]:3000', 'https://app.localhost', '', 'app.inrp2p.com']) {
      expect(siteWarmFromEnv({ ...PRODUCTION, CLIENT_BASE_URL: base }).on, base).toBe(false);
    }
  });

  it('SITE_WARM_INTERVAL_MS: 0 switches it off, a minute or more replaces the default, anything else is refused out loud', () => {
    expect(siteWarmFromEnv({ ...PRODUCTION, SITE_WARM_INTERVAL_MS: '0' })).toEqual({ on: false, reason: 'SITE_WARM_INTERVAL_MS=0' });
    expect(siteWarmFromEnv({ ...PRODUCTION, SITE_WARM_INTERVAL_MS: '240000' })).toEqual({ on: true, urls: URLS, intervalMs: 240_000 });
    for (const bad of ['59999', '1000', '3 min', '-1', '240000.5', '1e6']) {
      expect(siteWarmFromEnv({ ...PRODUCTION, SITE_WARM_INTERVAL_MS: bad }), bad).toEqual({ on: false, reason: 'SITE_WARM_INTERVAL_MS must be 0 (off) or at least 60000 milliseconds' });
    }
  });

  it('with the AWS template as it is: a worker release, which keeps the stack’s template, switches it on', () => {
    type Value = string | { Ref: string };
    const template = JSON.parse(readFileSync(path.join(import.meta.dirname, '../../../deploy/aws/inrp2p-aws.json'), 'utf8')) as {
      Parameters: Record<string, { Default?: unknown }>;
      Resources: { WorkerTask: { Properties: { ContainerDefinitions: { Environment: { Name: string; Value: Value }[] }[] } } };
    };
    const [container] = template.Resources.WorkerTask.Properties.ContainerDefinitions;
    const env = Object.fromEntries(container!.Environment.map((e) => [e.Name, typeof e.Value === 'string' ? e.Value : String(template.Parameters[e.Value.Ref]?.Default ?? '')]));
    expect(siteWarmFromEnv(env)).toEqual({ on: true, urls: URLS, intervalMs: SITE_WARM_INTERVAL_MS });
  });
});
