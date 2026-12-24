import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// The framework's cache has tests of its own: here every read goes to the source.
vi.mock('next/cache', () => ({ unstable_cache: <F>(read: F) => read }));

/**
 * Where the dollar beside India's price is taken from: the file the European Central Bank keeps ready, and its data API,
 * which can take the best part of a minute, only when the file is not given.
 */
const FILE = `<Cube><Cube time="2026-11-20"><Cube currency="USD" rate="1.099"/><Cube currency="INR" rate="101.85"/></Cube></Cube>`;
const API = `KEY,CURRENCY,TIME_PERIOD,OBS_VALUE\na,INR,2026-11-20,101.85\nb,USD,2026-11-20,1.099\n`;
const DOLLAR = [{ date: '2026-11-20', micro: 92_675_159n }];

describe('where the dollar is read', () => {
  let asked: string[];
  const bank = (file: () => Response, api: () => Response) =>
    vi.stubGlobal('fetch', async (url: string) => {
      const host = new URL(url).hostname;
      asked.push(host);
      return host === 'www.ecb.europa.eu' ? file() : api();
    });
  const read = async () => (await import('../src/server/premium.ts')).dollarFixes();

  beforeEach(() => {
    asked = [];
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('takes the ready file, and leaves the API alone', async () => {
    bank(() => new Response(FILE), () => new Response(API));
    expect(await read()).toEqual(DOLLAR);
    expect(asked).toEqual(['www.ecb.europa.eu']);
  });

  it.each([
    ['refused', () => new Response('Forbidden', { status: 403 })],
    ['a page instead of the rates', () => new Response('<html><body>Maintenance</body></html>')],
    [
      'no answer at all',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ])('asks the API for the same dollar when the file is not given: %s', async (_, file) => {
    bank(file, () => new Response(API));
    expect(await read()).toEqual(DOLLAR);
    expect(asked).toEqual(['www.ecb.europa.eu', 'data-api.ecb.europa.eu']);
  });

  it('goes without the dollar when neither answers, and does not ask again at once', async () => {
    bank(() => new Response('', { status: 503 }), () => new Response('', { status: 503 }));
    expect(await read()).toBeNull();
    expect(await read()).toBeNull();
    expect(asked).toEqual(['www.ecb.europa.eu', 'data-api.ecb.europa.eu']);
  });
});
