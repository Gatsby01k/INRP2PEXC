import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { decodeAttribution } from '../src/server/acquisition.ts';

vi.mock('server-only', () => ({}));

/**
 * The proxy runs at the edge, in the region nearest the person — not where the database is. These run it with no
 * database configured at all: had it opened one, `DATABASE_URL is required` would fail every case. It only turns away
 * a request that carries no session cookie for its surface; whether a session is worth anything is the page's check.
 */
const ENV = { DESK_HOST: 'desk.inrp2p.test', APP_HOST: 'app.inrp2p.test', PUBLIC_HOST: 'inrp2p.test' } as const;
const saved: Record<string, string | undefined> = {};
let proxy: (request: NextRequest) => Response | Promise<Response>;

beforeAll(async () => {
  for (const k of [...Object.keys(ENV), 'DATABASE_URL']) saved[k] = process.env[k];
  Object.assign(process.env, ENV);
  delete process.env.DATABASE_URL;
  ({ proxy } = await import('../src/proxy.ts'));
});
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const DESK_COOKIE = `__Secure-inrp2p-desk.session_token=${'t'.repeat(32)}.${'s'.repeat(43)}=`;
const APP_COOKIE = `__Secure-inrp2p-app.session_token=${'t'.repeat(32)}.${'s'.repeat(43)}=`;

function req(host: string, path: string, opts: { cookie?: string; html?: boolean; headers?: Record<string, string> } = {}): NextRequest {
  return new NextRequest(`https://${host}${path}`, {
    headers: {
      host,
      accept: opts.html ? 'text/html,application/xhtml+xml' : '*/*',
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
      ...opts.headers,
    },
  });
}

const passes = (r: Response) => r.headers.get('x-middleware-next') === '1';
/** A request header the proxy hands to the page (`NextResponse.next({ request: { headers } })`). */
const forwarded = (r: Response, name: string) => r.headers.get(`x-middleware-request-${name}`);

describe('the proxy reads no database', () => {
  it('sends a desk page request without a desk cookie to sign in, and refuses an API call with 401', async () => {
    const page = await proxy(req(ENV.DESK_HOST, '/rates', { html: true }));
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get('location')!).pathname).toBe('/sign-in');

    const api = await proxy(req(ENV.DESK_HOST, '/api/operator/me'));
    expect(api.status).toBe(401);
    expect(await api.json()).toEqual({ error: 'UNAUTHENTICATED' });

    // A router fetch for a page (not HTML) gets the same refusal an API call does.
    expect((await proxy(req(ENV.DESK_HOST, '/orders?_rsc=abc', { headers: { rsc: '1' } }))).status).toBe(401);
  });

  it('lets a request with the desk cookie through to the page, whose own check decides', async () => {
    const r = await proxy(req(ENV.DESK_HOST, '/orders', { html: true, cookie: DESK_COOKIE }));
    expect(passes(r)).toBe(true);
    expect(r.headers.get('content-security-policy')).toContain('nonce-');
  });

  it('does not take the client cookie on the desk host, nor the desk cookie on the client host', async () => {
    expect((await proxy(req(ENV.DESK_HOST, '/api/operator/me', { cookie: APP_COOKIE }))).status).toBe(401);
    expect((await proxy(req(ENV.APP_HOST, '/api/client/me', { cookie: DESK_COOKIE }))).status).toBe(401);
  });

  it('refuses a session-only path on the public host whatever cookie it carries', async () => {
    expect((await proxy(req(ENV.PUBLIC_HOST, '/exchange', { cookie: APP_COOKIE }))).status).toBe(401);
  });

  it('sends a person who types a workspace section on the public domain to the same page on the app host', async () => {
    for (const path of ['/traders/orders/TO-260919-0006', '/traders/apply', '/become-a-trader', '/exchange', '/sign-in', '/desk/deals?tab=links']) {
      const r = await proxy(req(ENV.PUBLIC_HOST, path, { html: true }));
      expect(r.status, path).toBe(307);
      expect(r.headers.get('location'), path).toBe(`https://${ENV.APP_HOST}${path}`);
    }
    // Only a browser's page request, and only the workspace's own sections: anything else is still refused.
    expect((await proxy(req(ENV.PUBLIC_HOST, '/traders/orders'))).status).toBe(401);
    // A friend's link to an innings lives on the app's host (ADR 0048): typed on the public domain, sent there.
    for (const path of ['/supercricket/c/6wt2q39b']) {
      const r = await proxy(req(ENV.PUBLIC_HOST, path, { html: true }));
      expect(r.status, path).toBe(307);
      expect(r.headers.get('location'), path).toBe(`https://${ENV.APP_HOST}${path}`);
    }
    expect((await proxy(req(ENV.PUBLIC_HOST, '/api/client/me', { html: true }))).status).toBe(401);
  });

  it('serves the game’s public page and a match’s from the site’s inside, each at one address (ADR 0051)', async () => {
    const rewrite = (r: Response) => r.headers.get('x-middleware-rewrite');
    const match = '/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026';
    for (const [path, inside] of [['/supercricket', '/lp/supercricket'], [match, '/lp/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026']] as const) {
      const r = await proxy(req(ENV.PUBLIC_HOST, path, { html: true }));
      expect(r.status, path).toBe(200);
      expect(new URL(rewrite(r)!).pathname, path).toBe(inside);
      expect(r.headers.get('content-security-policy'), path).toContain("frame-ancestors 'none'");
    }
    // The inside is not a second address: from outside it is sent to the one the page has.
    for (const [inside, path] of [['/lp/supercricket', '/supercricket'], ['/lp/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026', match]] as const) {
      const r = await proxy(req(ENV.PUBLIC_HOST, inside, { html: true }));
      expect(r.status, inside).toBe(308);
      expect(new URL(r.headers.get('location')!).pathname, inside).toBe(path);
    }
    // Typed with capitals, it is the page it names.
    const shouted = await proxy(req(ENV.PUBLIC_HOST, '/SuperCricket/India-vs-Sri-Lanka-1st-ODI-Delhi-2026', { html: true }));
    expect(shouted.status).toBe(308);
    expect(new URL(shouted.headers.get('location')!).pathname).toBe(match);
    // A path under the game's that is no match and no friend's link is the site's page-not-found, not a trip to the sign-in.
    for (const path of ['/supercricket/india-vs-england-1st-odi-delhi-2026', '/supercricket/x', '/lp/supercricket/nothing']) {
      const r = await proxy(req(ENV.PUBLIC_HOST, path, { html: true }));
      expect(r.headers.get('location'), path).toBeNull();
      expect(new URL(rewrite(r)!).pathname, path).toBe('/lp/missing');
    }
    // On the app's host the game's path is the game itself, as before, and a match's is nothing there.
    expect(rewrite(await proxy(req(ENV.APP_HOST, '/supercricket', { html: true })))).toBeNull();
    expect((await proxy(req(ENV.APP_HOST, match, { html: true }))).headers.get('location')).toContain('/sign-in');
  });

  it('gives a person who types an address the public site does not publish its page-not-found, not a JSON refusal', async () => {
    for (const path of ['/orders/TO-1', '/settings/team', '/help', '/wp-admin/setup.php', '/wp-login.php']) {
      const r = await proxy(req(ENV.PUBLIC_HOST, path, { html: true }));
      expect(r.status, path).toBe(200);
      expect(new URL(r.headers.get('x-middleware-rewrite')!).pathname, path).toBe('/lp/missing');
      expect(r.headers.get('location'), path).toBeNull();
    }
    // A call that is not a page request is still refused, as before; and the not-found's own path passes the gate.
    expect((await proxy(req(ENV.PUBLIC_HOST, '/orders/TO-1'))).status).toBe(401);
    expect(passes(await proxy(req(ENV.PUBLIC_HOST, '/lp/missing', { html: true })))).toBe(true);
  });

  it('sends an address of the public site written with capitals to its one spelling', async () => {
    for (const [from, to] of [['/Traders', '/traders'], ['/USDT-to-INR', '/usdt-to-inr'], ['/Is-INRP2P-Safe?x=1', '/is-inrp2p-safe?x=1'], ['/Acme-OTC', '/acme-otc']]) {
      const r = await proxy(req(ENV.PUBLIC_HOST, from!, { html: true }));
      expect(r.status, from).toBe(308);
      expect(r.headers.get('location'), from).toBe(`https://${ENV.PUBLIC_HOST}${to}`);
    }
    // Not a second address for an inside path, and nothing on the other hosts.
    expect((await proxy(req(ENV.PUBLIC_HOST, '/HOME', { html: true }))).status).not.toBe(308);
    expect((await proxy(req(ENV.APP_HOST, '/Exchange', { html: true }))).status).not.toBe(308);
  });

  it('serves the home-screen icon on every host, by its old names too', async () => {
    for (const host of [ENV.PUBLIC_HOST, ENV.APP_HOST, ENV.DESK_HOST]) {
      expect(passes(await proxy(req(host, '/apple-icon.png'))), host).toBe(true);
      for (const old of ['/apple-touch-icon.png', '/apple-touch-icon-precomposed.png']) {
        const r = await proxy(req(host, old));
        expect(new URL(r.headers.get('x-middleware-rewrite')!).pathname, `${host}${old}`).toBe('/apple-icon.png');
      }
    }
  });

  it('opens the home page at its app section from the address the app is advertised at, and hands out the app file (ADR 0035)', async () => {
    for (const path of ['/app', '/APP', '/app/', '/app?utm_source=telegram']) {
      const r = await proxy(req(ENV.PUBLIC_HOST, path, { html: true }));
      expect(r.status, path).toBe(307);
      const to = new URL(r.headers.get('location')!);
      expect(`${to.host}${to.pathname}${to.hash}`, path).toBe(`${ENV.PUBLIC_HOST}/#app`);
    }
    expect(new URL((await proxy(req(ENV.PUBLIC_HOST, '/app?utm_source=telegram', { html: true }))).headers.get('location')!).search).toBe('?utm_source=telegram');
    // The file, to a browser's download as to anything else; only on the public host, and nothing beside it.
    expect(passes(await proxy(req(ENV.PUBLIC_HOST, '/download/inrp2p.apk', { html: true })))).toBe(true);
    expect(passes(await proxy(req(ENV.PUBLIC_HOST, '/download/inrp2p.apk')))).toBe(true);
    expect(passes(await proxy(req(ENV.PUBLIC_HOST, '/download/other.apk', { html: true })))).toBe(false);
    // On the app host `/app` is no advert: it is a workspace path like any other, behind sign-in.
    expect((await proxy(req(ENV.APP_HOST, '/app', { html: true }))).headers.get('location') ?? '').not.toContain('#app');
  });

  it('keeps the version of the Android app that opens a page in a cookie, and leaves it out of where the app lands (ADR 0035 §2.7)', async () => {
    const app = { referer: 'android-app://com.inrp2p.app/' };
    const r = await proxy(req(ENV.APP_HOST, '/?app-version=3', { html: true, headers: app }));
    expect(r.status).toBe(307);
    const to = new URL(r.headers.get('location')!);
    expect(`${to.pathname}${to.search}`).toBe('/exchange');
    const cookie = r.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^inrp2p-app-version=3;/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=34560000/);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).not.toMatch(/HttpOnly/i);
    // A deal link the app opens says it too — kept, and not carried through the sign-in to the deal — and a page it
    // opens without saying is an app from before 1.2.
    const deal = await proxy(req(ENV.APP_HOST, '/trades/T-1?app-version=3', { html: true, headers: app }));
    expect(deal.headers.get('set-cookie')).toMatch(/^inrp2p-app-version=3;/);
    const signIn = new URL(deal.headers.get('location')!);
    expect(`${signIn.pathname}${signIn.search}`).toBe('/sign-in?next=%2Ftrades%2FT-1');
    expect((await proxy(req(ENV.APP_HOST, '/', { html: true, headers: app }))).headers.get('set-cookie')).toMatch(/^inrp2p-app-version=0;/);
    // Anything else in the address's place is dropped from it; the address's other parameters stay.
    const bad = await proxy(req(ENV.APP_HOST, '/?app-version=%3Cx%3E&side=buy', { html: true }));
    expect(new URL(bad.headers.get('location')!).search).toBe('?side=buy');
    // Only the app is believed: the same address from a link anywhere else keeps nothing, and neither does another host.
    expect(bad.headers.get('set-cookie')).toBeNull();
    expect((await proxy(req(ENV.APP_HOST, '/?app-version=1', { html: true, headers: { referer: 'https://t.me/' } }))).headers.get('set-cookie')).toBeNull();
    expect((await proxy(req(ENV.APP_HOST, '/', { html: true }))).headers.get('set-cookie')).toBeNull();
    expect((await proxy(req(ENV.PUBLIC_HOST, '/', { html: true, headers: app }))).headers.get('set-cookie') ?? '').not.toMatch(/inrp2p-app-version/);
  });

  it('opens SuperCricket and a link to an innings on the app host to anybody, and asks a session for the rest (ADR 0048)', async () => {
    for (const path of ['/supercricket', '/supercricket/c/6wt2q39b']) expect(passes(await proxy(req(ENV.APP_HOST, path, { html: true }))), path).toBe(true);
    const other = await proxy(req(ENV.APP_HOST, '/supercricket/x', { html: true }));
    expect(other.status).toBe(307);
    expect(new URL(other.headers.get('location')!).pathname).toBe('/sign-in');
  });

  it('keeps sign-in, the auth endpoints and the probes open', async () => {
    expect(passes(await proxy(req(ENV.DESK_HOST, '/sign-in', { html: true })))).toBe(true);
    expect(passes(await proxy(req(ENV.DESK_HOST, '/api/auth/sign-in/email')))).toBe(true);
    expect(passes(await proxy(req(ENV.DESK_HOST, '/api/health/live')))).toBe(true);
  });
});

describe('back to where a client was going (SECURITY §2.3a)', () => {
  it('a deep link without a session goes to sign in with it, as before', async () => {
    const r = await proxy(req(ENV.APP_HOST, '/desks/acme-otc?amount=500', { html: true }));
    const to = new URL(r.headers.get('location')!);
    expect(to.pathname).toBe('/sign-in');
    expect(to.searchParams.get('next')).toBe('/desks/acme-otc?amount=500');
  });

  it('hands the page the path, so a session that turns out to be over still comes back to it', async () => {
    const r = await proxy(req(ENV.APP_HOST, '/desks/acme-otc?amount=500&_rsc=xyz', { cookie: APP_COOKIE, headers: { rsc: '1' } }));
    expect(passes(r)).toBe(true);
    expect(forwarded(r, 'x-inrp2p-return')).toBe('/desks/acme-otc?amount=500');
  });

  it('keeps the deal somebody wrote on the site, through sign-in and for a session that is over (D-52)', async () => {
    const r = await proxy(req(ENV.APP_HOST, '/exchange?direction=sell&amount=500&lang=hi&utm_source=google', { html: true }));
    const to = new URL(r.headers.get('location')!);
    expect(to.pathname).toBe('/sign-in');
    expect(to.searchParams.get('next')).toBe('/exchange?direction=sell&amount=500');
    const signedIn = await proxy(req(ENV.APP_HOST, '/exchange?direction=buy&amount=10000&in=inr&_rsc=xyz', { cookie: APP_COOKIE, headers: { rsc: '1' } }));
    expect(forwarded(signedIn, 'x-inrp2p-return')).toBe('/exchange?direction=buy&amount=10000&in=inr');
    // Nothing but a deal is carried: an address made up around one brings none of the rest along.
    const odd = await proxy(req(ENV.APP_HOST, '/exchange?amount=%22%3E%3Cb%3E&next=%2F%2Fevil.example', { html: true }));
    expect(`${new URL(odd.headers.get('location')!).pathname}${new URL(odd.headers.get('location')!).search}`).toBe('/sign-in');
  });

  it('never passes on a value the browser sent, and gives none for the Exchange itself', async () => {
    const forged = await proxy(req(ENV.APP_HOST, '/exchange', { cookie: APP_COOKIE, headers: { 'x-inrp2p-return': '//evil.example' } }));
    expect(passes(forged)).toBe(true);
    expect(forwarded(forged, 'x-inrp2p-return')).toBeNull();
    // The headers the page will see are exactly the listed ones: the browser's value is dropped, not merely unset.
    expect(forged.headers.get('x-middleware-override-headers')!.split(',')).not.toContain('x-inrp2p-return');
  });
});

describe('the trader acquisition page (migration 0053)', () => {
  const rewrite = (r: Response) => r.headers.get('x-middleware-rewrite');
  const touchCookie = (r: Response) => /inrp2p_touch=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? null;

  it('serves `inrp2p.com/traders` itself — not the workspace — and remembers where the visitor came from', async () => {
    const r = await proxy(req(ENV.PUBLIC_HOST, '/traders?utm_source=Telegram&utm_medium=post&utm_campaign=Launch%20Day&ref=ABC&for=otc', { html: true }));
    expect(new URL(rewrite(r)!).pathname).toBe('/lp/traders');
    const cookie = touchCookie(r);
    expect(cookie).not.toBeNull();
    const a = decodeAttribution(cookie);
    expect(a?.first).toMatchObject({ source: 'telegram', medium: 'post', campaign: 'launch-day', ref: 'abc', click: null });
    expect(a?.segment).toBe('otc');
    // The page gets the same attribution in a header: on a first visit the cookie exists only on this response.
    expect(forwarded(r, 'x-inrp2p-touch')).toBe(cookie);
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    expect(r.headers.get('set-cookie')).toMatch(/SameSite=lax/i);
  });

  it('keeps the first touch and the visitor, and takes a new last touch only from a visit that says where it came from', async () => {
    const first = touchCookie(await proxy(req(ENV.PUBLIC_HOST, '/traders?utm_source=telegram', { html: true })))!;
    const direct = await proxy(req(ENV.PUBLIC_HOST, '/traders', { html: true, cookie: `inrp2p_touch=${first}` }));
    expect(touchCookie(direct)).toBeNull();
    expect(forwarded(direct, 'x-inrp2p-touch')).toBe(first);
    const again = await proxy(req(ENV.PUBLIC_HOST, '/traders?utm_source=linkedin&li_fat_id=abc-123', { html: true, cookie: `inrp2p_touch=${first}` }));
    const a = decodeAttribution(touchCookie(again))!;
    expect(a.visitor).toBe(decodeAttribution(first)!.visitor);
    expect(a.first.source).toBe('telegram');
    expect(a.last).toMatchObject({ source: 'linkedin', click: 'LINKEDIN', clickId: 'abc-123' });
  });

  it('reads a referring host, never its path, and not one of INRP2P’s own', async () => {
    const out = await proxy(req(ENV.PUBLIC_HOST, '/traders', { html: true, headers: { referer: 'https://www.linkedin.com/feed/update/urn:li:activity:1?x=secret' } }));
    expect(decodeAttribution(touchCookie(out))!.first.referrer).toBe('linkedin.com');
    const own = await proxy(req(ENV.PUBLIC_HOST, '/traders', { html: true, headers: { referer: `https://${ENV.PUBLIC_HOST}/usdt-to-inr` } }));
    expect(decodeAttribution(touchCookie(own))!.first.referrer).toBeNull();
  });

  it('has one address: the inside of the rewrite is sent back to it, and a forged attribution header never reaches a page', async () => {
    const inside = await proxy(req(ENV.PUBLIC_HOST, '/lp/traders?for=inr', { html: true }));
    expect(inside.status).toBe(308);
    expect(new URL(inside.headers.get('location')!).pathname).toBe('/traders');
    const forged = await proxy(req(ENV.PUBLIC_HOST, '/usdt-to-inr', { html: true, headers: { 'x-inrp2p-touch': 'forged' } }));
    expect(passes(forged)).toBe(true);
    expect(forwarded(forged, 'x-inrp2p-touch')).toBeNull();
  });

  it('carries the attribution into the app host’s own cookie at the trader sign-in, and cleans the address', async () => {
    const token = touchCookie(await proxy(req(ENV.PUBLIC_HOST, '/traders?utm_source=telegram&ref=partner-1', { html: true })))!;
    const r = await proxy(req(ENV.APP_HOST, `/become-a-trader?t=${token}&for=inr`, { html: true }));
    expect(r.status).toBe(307);
    const to = new URL(r.headers.get('location')!);
    expect(to.pathname).toBe('/become-a-trader');
    expect(to.searchParams.get('t')).toBeNull();
    expect(to.searchParams.get('for')).toBe('inr');
    const carried = decodeAttribution(touchCookie(r))!;
    expect(carried).toMatchObject({ visitor: decodeAttribution(token)!.visitor, segment: 'inr' });
    expect(carried.first).toMatchObject({ source: 'telegram', ref: 'partner-1' });
    // A token that is not an attribution is dropped: the address is still cleaned, and nothing is remembered.
    const bad = await proxy(req(ENV.APP_HOST, '/become-a-trader?t=not-a-token', { html: true }));
    expect(bad.status).toBe(307);
    expect(touchCookie(bad)).toBeNull();
  });
});

describe('a campaign that lands anywhere on the public site (ADR 0052)', () => {
  const rewrite = (r: Response) => r.headers.get('x-middleware-rewrite');
  const touchCookie = (r: Response) => /inrp2p_touch=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? null;
  const nameCookie = (r: Response) => /inrp2p_name=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? null;

  it('is remembered on the home page, a guide, a desk’s page and the game’s — and a visit that says nothing is given nothing', async () => {
    const home = await proxy(req(ENV.PUBLIC_HOST, '/?utm_source=telegram&utm_campaign=naam', { html: true }));
    expect(new URL(rewrite(home)!).pathname).toBe('/home');
    expect(decodeAttribution(touchCookie(home))?.first).toMatchObject({ source: 'telegram', campaign: 'naam' });
    const guide = await proxy(req(ENV.PUBLIC_HOST, '/usdt-to-inr', { html: true, headers: { referer: 'https://www.google.com/search?q=usdt' } }));
    expect(decodeAttribution(touchCookie(guide))?.first).toMatchObject({ source: null, referrer: 'google.com' });
    const desk = await proxy(req(ENV.PUBLIC_HOST, '/sharma-otc?ref=sharma-otc', { html: true }));
    expect(new URL(rewrite(desk)!).pathname).toBe('/public-desk/sharma-otc');
    expect(decodeAttribution(touchCookie(desk))?.first.ref).toBe('sharma-otc');
    // SuperCricket's public page and a match's under it (ADR 0051), where a match-day post sends people.
    const match = '/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026';
    for (const [path, inside] of [['/supercricket', '/lp/supercricket'], [match, `/lp${match}`]] as const) {
      const game = await proxy(req(ENV.PUBLIC_HOST, `${path}?utm_source=telegram&utm_campaign=match-day`, { html: true }));
      expect(new URL(rewrite(game)!).pathname, path).toBe(inside);
      expect(decodeAttribution(touchCookie(game))?.first, path).toMatchObject({ source: 'telegram', campaign: 'match-day' });
    }
    for (const path of ['/', '/usdt-to-inr', '/sharma-otc', '/supercricket', match]) {
      expect(touchCookie(await proxy(req(ENV.PUBLIC_HOST, path, { html: true })))).toBeNull();
      // Moving between INRP2P's own pages is not an arrival either.
      expect(touchCookie(await proxy(req(ENV.PUBLIC_HOST, path, { html: true, headers: { referer: `https://${ENV.PUBLIC_HOST}/traders` } })))).toBeNull();
    }
    // Only a page request: a fetch for data with the same address sets nothing.
    expect(touchCookie(await proxy(req(ENV.PUBLIC_HOST, '/?utm_source=telegram')))).toBeNull();
  });

  it('keeps the visitor it already knows: the first touch stays, a later campaign becomes the last', async () => {
    const first = touchCookie(await proxy(req(ENV.PUBLIC_HOST, '/?utm_source=telegram&utm_campaign=naam', { html: true })))!;
    const again = await proxy(req(ENV.PUBLIC_HOST, '/usdt-to-inr?utm_source=linkedin', { html: true, cookie: `inrp2p_touch=${first}` }));
    const a = decodeAttribution(touchCookie(again))!;
    expect(a.visitor).toBe(decodeAttribution(first)!.visitor);
    expect([a.first.source, a.last.source]).toEqual(['telegram', 'linkedin']);
    // The trader page then reads the same visitor.
    const traders = await proxy(req(ENV.PUBLIC_HOST, '/traders', { html: true, cookie: `inrp2p_touch=${touchCookie(again)}` }));
    expect(decodeAttribution(forwarded(traders, 'x-inrp2p-touch'))?.visitor).toBe(a.visitor);
  });

  it('serves the partner page on the public host and always knows its visitor', async () => {
    const r = await proxy(req(ENV.PUBLIC_HOST, '/partners', { html: true }));
    expect(passes(r)).toBe(true);
    const a = decodeAttribution(touchCookie(r));
    expect(a).not.toBeNull();
    expect(a?.first).toMatchObject({ source: null, ref: null });
    // Written with capitals it is the same page, and it is never a desk's.
    expect((await proxy(req(ENV.PUBLIC_HOST, '/Partners', { html: true }))).status).toBe(308);
    expect(rewrite(r)).toBeNull();
  });

  it('never names a visitor twice: the inside of a rewrite sets nothing', async () => {
    const inner = await proxy(req(ENV.PUBLIC_HOST, '/home?utm_source=telegram', { html: true, headers: { 'x-inrp2p-nonce': 'n' } }));
    expect(touchCookie(inner)).toBeNull();
  });

  it('keeps a desk name claimed on the trader page in the app host’s own cookie, and cleans the address', async () => {
    const r = await proxy(req(ENV.APP_HOST, '/become-a-trader?name=sharma-otc&for=otc', { html: true }));
    expect(r.status).toBe(307);
    const to = new URL(r.headers.get('location')!);
    expect([to.pathname, to.searchParams.get('name'), to.searchParams.get('for')]).toEqual(['/become-a-trader', null, 'otc']);
    expect(nameCookie(r)).toBe('sharma-otc');
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/i);
    // Anything that is not an address a desk could have is dropped, with the parameter.
    for (const bad of ['Sharma%20OTC', 'a', 'x--y', '<script>', 'a'.repeat(31)]) {
      const refused = await proxy(req(ENV.APP_HOST, `/become-a-trader?name=${bad}`, { html: true }));
      expect(refused.status).toBe(307);
      expect(nameCookie(refused)).toBeNull();
    }
    // The public host answers whether a name is free without a session.
    expect(passes(await proxy(req(ENV.PUBLIC_HOST, '/api/desk-name?name=sharma-otc')))).toBe(true);
    expect(passes(await proxy(req(ENV.APP_HOST, '/api/desk-name?name=sharma-otc')))).toBe(false);
  });
});

/** A link from the site carries the language it was read in to the app: `/exchange?direction=sell&lang=hi`. */
describe('the language a link asks for (DECISIONS D-47)', () => {
  const kept = (r: Response) => /(?:^|,\s*)inrp2p_lang=([^;]*)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? null;

  it('answers that very page in it, and is kept for a year on the host it was opened on', async () => {
    for (const [host, path] of [[ENV.APP_HOST, '/exchange?direction=sell&lang=hi'], [ENV.PUBLIC_HOST, '/?lang=hi']] as const) {
      const r = await proxy(req(host, path, { html: true, cookie: APP_COOKIE }));
      expect(kept(r), host).toBe('hi');
      expect(r.headers.get('set-cookie'), host).toMatch(/Max-Age=31536000/i);
    }
    expect(forwarded(await proxy(req(ENV.APP_HOST, '/exchange?lang=hg', { html: true, cookie: APP_COOKIE })), 'x-inrp2p-lang')).toBe('hg');
  });

  it('is kept on the way to sign in, and is not part of the address the person comes back to', async () => {
    const r = await proxy(req(ENV.APP_HOST, '/trades/T-1?lang=hi', { html: true }));
    expect(kept(r)).toBe('hi');
    const to = new URL(r.headers.get('location')!);
    expect(`${to.pathname}${to.search}`).toBe('/sign-in?next=%2Ftrades%2FT-1');
  });

  it('is written once: a choice the cookie already holds is not set again', async () => {
    expect(kept(await proxy(req(ENV.APP_HOST, '/exchange?lang=hi', { html: true, cookie: `${APP_COOKIE}; inrp2p_lang=hi` })))).toBeNull();
    expect(kept(await proxy(req(ENV.APP_HOST, '/exchange', { html: true, cookie: APP_COOKIE })))).toBeNull();
  });

  it('is only one the window speaks, never the desk’s, and never the browser’s own word for it', async () => {
    const unknown = await proxy(req(ENV.APP_HOST, '/exchange?lang=ta', { html: true, cookie: APP_COOKIE }));
    expect([kept(unknown), forwarded(unknown, 'x-inrp2p-lang')]).toEqual([null, null]);
    const desk = await proxy(req(ENV.DESK_HOST, '/orders?lang=hi', { html: true, cookie: DESK_COOKIE }));
    expect([kept(desk), forwarded(desk, 'x-inrp2p-lang')]).toEqual([null, null]);
    const said = await proxy(req(ENV.APP_HOST, '/exchange', { html: true, cookie: APP_COOKIE, headers: { 'x-inrp2p-lang': 'hi' } }));
    expect(forwarded(said, 'x-inrp2p-lang')).toBeNull();
  });
});
