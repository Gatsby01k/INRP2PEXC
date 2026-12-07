import { describe, expect, it } from 'vitest';
import { RESERVED_DESK_HANDLES, isReservedHandle } from '@inrp2p/kernel';
import { APK_PATH, ASSET_LINKS_PATH, DESK_PAGE_PREFIX, GAME_PATH, GAME_SITE_PATH, MANIFEST_PATH, MARKET_RATE_PATH, PREMIUM_CSV_PATH, PREMIUM_PAGE_PATH, PUBLIC_HOME_PATH, deskHandleOfPath, gamePathOfSite, gameSitePathOf, gateFor, isDeskPagePath, isGamePath, isMatchPage, isWorkspacePath, safeReturnPath, surfaceForHost } from '../src/server/surface.ts';
import { SITE_PATHS } from '../src/content/site.ts';

const hosts = { deskHost: 'desk.inrp2p.com', appHost: 'app.inrp2p.com', publicHost: 'inrp2p.com' };

describe('proxy gating', () => {
  it('maps hosts to surfaces (case-insensitive, port ignored)', () => {
    expect(surfaceForHost('DESK.inrp2p.com:443', hosts)).toBe('OPERATOR');
    expect(surfaceForHost('app.inrp2p.com', hosts)).toBe('CLIENT');
    expect(surfaceForHost('inrp2p.com', hosts)).toBe('PUBLIC');
    expect(surfaceForHost(null, hosts)).toBe('PUBLIC');
  });

  it.each(['/', '/desk', '/orders', '/api/operator/me', '/api/operator/x/y', '/api/authx', '/api/auth-bypass', '/API/AUTH/x', '/rates/'])(
    'desk path %s requires an MFA-verified operator session',
    (path) => {
      expect(gateFor('OPERATOR', path)).toBe('OPERATOR_SESSION');
    },
  );

  it.each(['/api/auth', '/api/auth/sign-in/email', '/api/auth/two-factor/verify-totp'])('desk auth endpoint %s is served by Better Auth', (path) => {
    expect(gateFor('OPERATOR', path)).toBe('AUTH_ENDPOINT');
  });

  it('serves only the sign-in page itself without a session, and nothing that looks like it', () => {
    expect(gateFor('OPERATOR', '/sign-in')).toBe('OPERATOR_SIGN_IN');
    expect(gateFor('OPERATOR', '/sign-in/')).toBe('OPERATOR_SIGN_IN');
    for (const path of ['/sign-in/x', '/sign-inx', '/x/sign-in', '/desk?next=/sign-in']) {
      expect(gateFor('OPERATOR', path)).toBe('OPERATOR_SESSION');
    }
  });

  it('client host APIs require a client session; the public host never serves auth', () => {
    expect(gateFor('CLIENT', '/api/client/me')).toBe('CLIENT_SESSION');
    expect(gateFor('CLIENT', '/api/auth/sign-in/email-otp')).toBe('AUTH_ENDPOINT');
    expect(gateFor('PUBLIC', '/api/auth/sign-in/email')).toBe('CLIENT_SESSION');
  });

  it('serves the client sign-in page without a session, and every other client page with one', () => {
    expect(gateFor('CLIENT', '/sign-in')).toBe('CLIENT_SIGN_IN');
    expect(gateFor('CLIENT', '/sign-in/')).toBe('CLIENT_SIGN_IN');
    for (const path of ['/', '/exchange', '/history', '/trades/IX-260916-1842', '/sign-in/x', '/sign-inx']) {
      expect(gateFor('CLIENT', path)).toBe('CLIENT_SESSION');
    }
  });

  it('serves "Become a trader" without a session on the client host only, and nothing beneath it', () => {
    expect(gateFor('CLIENT', '/become-a-trader')).toBe('CLIENT_SIGN_IN');
    expect(gateFor('CLIENT', '/become-a-trader/')).toBe('CLIENT_SIGN_IN');
    for (const path of ['/become-a-trader/x', '/become-a-traderx', '/traders', '/traders/apply']) {
      expect(gateFor('CLIENT', path), path).toBe('CLIENT_SESSION');
    }
    expect(gateFor('PUBLIC', '/become-a-trader')).toBe('CLIENT_SESSION');
    expect(gateFor('OPERATOR', '/become-a-trader')).toBe('OPERATOR_SESSION');
  });

  it('answers the app manifest and the Android app statement without a session, on the client host only (ADR 0035)', () => {
    for (const path of [MANIFEST_PATH, ASSET_LINKS_PATH]) {
      expect(gateFor('CLIENT', path), path).toBe('PUBLIC');
      expect(gateFor('PUBLIC', path), path).toBe('CLIENT_SESSION');
    }
    // ADR 0044: the desk is an app too — its own manifest, without a session; the Android statement stays the client's.
    expect(gateFor('OPERATOR', MANIFEST_PATH)).toBe('PUBLIC');
    expect(gateFor('OPERATOR', ASSET_LINKS_PATH)).toBe('OPERATOR_SESSION');
    for (const path of ['/manifest.json', '/manifest.webmanifest/x', '/sw.js']) expect(gateFor('OPERATOR', path), path).toBe('OPERATOR_SESSION');
    for (const path of ['/.well-known', '/.well-known/x', '/.well-known/assetlinks.jsonx', '/manifest.json']) {
      expect(gateFor('CLIENT', path), path).toBe('CLIENT_SESSION');
    }
  });

  it('hands out the Android app as a file on the public host, and nothing else under its folder (ADR 0035)', () => {
    expect(gateFor('PUBLIC', APK_PATH)).toBe('PUBLIC');
    for (const path of ['/download/x.apk', '/download/inrp2p.apkx', '/download/inrp2p.apk/x']) expect(gateFor('PUBLIC', path), path).toBe('CLIENT_SESSION');
  });

  it('publishes the market rate the home page estimates with on the public host only (ADR 0025)', () => {
    expect(gateFor('PUBLIC', MARKET_RATE_PATH)).toBe('PUBLIC');
    expect(gateFor('CLIENT', MARKET_RATE_PATH)).toBe('CLIENT_SESSION');
    expect(gateFor('OPERATOR', MARKET_RATE_PATH)).toBe('OPERATOR_SESSION');
    expect(gateFor('PUBLIC', `${MARKET_RATE_PATH}/x`)).toBe('CLIENT_SESSION');
    // The premium's days, for anyone to cite: published on the public host and nowhere else.
    expect(gateFor('PUBLIC', PREMIUM_CSV_PATH)).toBe('PUBLIC');
    expect(gateFor('CLIENT', PREMIUM_CSV_PATH)).toBe('CLIENT_SESSION');
    expect(gateFor('OPERATOR', PREMIUM_CSV_PATH)).toBe('OPERATOR_SESSION');
    // The masthead links every public page to the premium page by this constant: it must name the page that exists.
    expect(SITE_PATHS).toContain(PREMIUM_PAGE_PATH);
    expect(gateFor('PUBLIC', PREMIUM_PAGE_PATH)).toBe('PUBLIC');
  });

  it('publishes the quote link on the public host (D-01)', () => {
    expect(gateFor('PUBLIC', '/q/AbCdEfGhIjKlMnOpQrStUv')).toBe('PUBLIC');
    expect(gateFor('PUBLIC', '/q')).toBe('PUBLIC');
  });

  it('publishes the site’s routes and nothing else (PRODUCT §7.4 and the search guides)', () => {
    for (const path of SITE_PATHS) {
      expect(gateFor('PUBLIC', path), `${path} must be published`).toBe('PUBLIC');
    }
    expect(SITE_PATHS).toHaveLength(15);
    // `/home` is the inside of the rewrite that serves `/`, and the proxy runs again on it, so it passes the
    // gate. It is not a second address: the proxy redirects a request that arrives there from outside.
    expect(gateFor('PUBLIC', PUBLIC_HOME_PATH)).toBe('PUBLIC');
    // Everything else on this host is refused rather than rendered — including anything that merely looks like
    // a published path.
    for (const path of ['/exchange', '/sign-in', '/qx', '/x/q/token', '/usdt-to-inr/x', '/api/auth', '/pnl', '/sitemap.xml.bak', '/Konkan', '/konkan/x', '/public-desk', '/public-desk/a/b']) {
      expect(gateFor('PUBLIC', path), `${path} must not be published`).toBe('CLIENT_SESSION');
    }
  });

  it('publishes a desk’s page at one segment in a handle’s shape, and its deal links (ADR 0020)', () => {
    expect(deskHandleOfPath('/konkan')).toBe('konkan');
    expect(gateFor('PUBLIC', '/konkan')).toBe('PUBLIC');
    expect(gateFor('PUBLIC', '/d/0ajAqF56tH9u3ObWXeE5gt')).toBe('PUBLIC');
    // The inside of its rewrite passes the gate; the proxy sends an outside request there back to `/<handle>`.
    expect(isDeskPagePath(`${DESK_PAGE_PREFIX}/konkan`)).toBe(true);
    expect(gateFor('PUBLIC', `${DESK_PAGE_PREFIX}/konkan`)).toBe('PUBLIC');
    // Never a site page, nor any path the site, the app or the desk keeps for itself; never on the other hosts.
    for (const path of SITE_PATHS) expect(deskHandleOfPath(path), path).toBeNull();
    for (const name of RESERVED_DESK_HANDLES) expect(deskHandleOfPath(`/${name}`), name).toBeNull();
    for (const path of ['/ab', '/-konkan', '/konkan-', '/KONKAN', '/konkan.html', '/konkan/', '/a'.repeat(1) + 'b'.repeat(30)]) expect(deskHandleOfPath(path), path).toBeNull();
    expect(gateFor('CLIENT', '/konkan')).toBe('CLIENT_SESSION');
    expect(gateFor('OPERATOR', '/konkan')).toBe('OPERATOR_SESSION');
  });

  it('knows the workspace’s own sections, and nothing that merely starts like one', () => {
    for (const p of ['/traders', '/traders/', '/traders/orders/TO-1', '/become-a-trader', '/exchange', '/trades/IX-1', '/desk', '/desk/prices', '/desks/konkan', '/sign-in']) {
      expect(isWorkspacePath(p), p).toBe(true);
    }
    for (const p of ['/', '/tradersx', '/desktop', '/orders', '/q/abc', '/usdt-to-inr', '/api/client/me']) {
      expect(isWorkspacePath(p), p).toBe(false);
    }
  });

  it('goes back after signing in only to a path on the same host', () => {
    for (const ok of ['/desks/konkan?direction=SELL_USDT&amount=1000', '/d/0ajAqF56tH9u3ObWXeE5gt', '/trades/IX-260919-0011']) expect(safeReturnPath(ok), ok).toBe(ok);
    for (const bad of ['', '/', 'desks/konkan', '//evil.example/x', '/\\evil.example', 'https://evil.example', '/sign-in', '/sign-in?next=/x', '/api/auth/x', '/a\nb', '/'.padEnd(600, 'x'), 42, null]) {
      expect(safeReturnPath(bad), String(bad)).toBeNull();
    }
  });

  it('lets Telegram reach the bot’s webhook on the public host only', () => {
    expect(gateFor('PUBLIC', '/api/telegram/webhook')).toBe('PUBLIC');
    expect(gateFor('PUBLIC', '/api/telegram/webhook/x')).toBe('CLIENT_SESSION');
    expect(gateFor('CLIENT', '/api/telegram/webhook')).toBe('CLIENT_SESSION');
    expect(gateFor('OPERATOR', '/api/telegram/webhook')).toBe('OPERATOR_SESSION');
  });

  it('serves the robot email’s stop link without a session on the client host only (ADR 0034), and the robot’s page with one', () => {
    expect(gateFor('CLIENT', '/robot-quiet/0190a2b3-0000-7000-8000-000000000000.abcdefghijklmnopqrstuvwxyz012345')).toBe('PUBLIC');
    expect(gateFor('CLIENT', '/robot-quiet/')).toBe('CLIENT_SESSION');
    expect(gateFor('CLIENT', '/robot')).toBe('CLIENT_SESSION');
    expect(gateFor('PUBLIC', '/robot-quiet/x.y')).toBe('CLIENT_SESSION');
    expect(gateFor('OPERATOR', '/robot-quiet/x.y')).toBe('OPERATOR_SESSION');
  });

  it('opens SuperCricket and a friend’s link to an innings on the app host without a session, and nothing else under it (ADR 0048)', () => {
    expect(GAME_PATH).toBe('/supercricket');
    for (const path of [GAME_PATH, '/supercricket/c/6wt2q39b', '/supercricket/c/abcdefgh']) {
      expect(isGamePath(path), path).toBe(true);
      expect(gateFor('CLIENT', path), path).toBe('PUBLIC');
    }
    // A code is eight of the letters a person cannot misread; anything else under the game is the workspace's, behind a session.
    // (A trailing slash is the same address: the gate reads every path without one.)
    expect(gateFor('CLIENT', '/supercricket/')).toBe('PUBLIC');
    for (const path of ['/supercricket/c', '/supercricket/c/6wt2q39', '/supercricket/c/6wt2q39bb', '/supercricket/c/6WT2Q39B', '/supercricket/c/6wt2q30b', '/supercricket/c/6wt2ql9b', '/supercricket/x', '/supercricketx']) {
      expect(isGamePath(path), path).toBe(false);
      expect(gateFor('CLIENT', path), path).toBe('CLIENT_SESSION');
    }
    // The public domain sends a person to the app's host for it (a workspace section); the desk never serves it.
    expect(isWorkspacePath(GAME_PATH)).toBe(true);
    expect(isWorkspacePath('/supercricket/c/6wt2q39b')).toBe(true);
    expect(gateFor('OPERATOR', GAME_PATH)).toBe('OPERATOR_SESSION');
    expect(isReservedHandle('supercricket')).toBe(true);
  });

  it('publishes the game’s page and the season’s matches on the public domain, each at one address (ADR 0051)', () => {
    const match = '/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026';
    // The game's page is one of the site's own; a match's page is one the fixtures list.
    expect(gateFor('PUBLIC', GAME_PATH)).toBe('PUBLIC');
    expect(isMatchPage(match)).toBe(true);
    expect(gateFor('PUBLIC', match)).toBe('PUBLIC');
    for (const path of ['/supercricket/india-vs-england-1st-odi-delhi-2026', '/supercricket/x', '/supercricket/c', '/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026/more']) {
      expect(isMatchPage(path), path).toBe(false);
      expect(gateFor('PUBLIC', path), path).toBe('CLIENT_SESSION');
    }
    // Both are rendered from the site's own inside, as `/` is from `/home`: there and back is one mapping.
    expect(gameSitePathOf(GAME_PATH)).toBe(GAME_SITE_PATH);
    expect(gameSitePathOf(match)).toBe(`${GAME_SITE_PATH}/india-vs-sri-lanka-1st-odi-delhi-2026`);
    expect(gameSitePathOf('/supercricket/c/6wt2q39b')).toBeNull();
    expect(gameSitePathOf('/usdt-to-inr')).toBeNull();
    expect(gamePathOfSite(GAME_SITE_PATH)).toBe(GAME_PATH);
    expect(gamePathOfSite(`${GAME_SITE_PATH}/india-vs-sri-lanka-1st-odi-delhi-2026`)).toBe(match);
    expect(gamePathOfSite(`${GAME_SITE_PATH}/nothing`)).toBeNull();
    expect(gamePathOfSite('/lp/traders')).toBeNull();
    // The inside passes the public gate only as that rewrite's inside; on the app's host it is behind a session, and no page.
    expect(gateFor('PUBLIC', GAME_SITE_PATH)).toBe('PUBLIC');
    expect(gateFor('PUBLIC', `${GAME_SITE_PATH}/india-vs-sri-lanka-1st-odi-delhi-2026`)).toBe('PUBLIC');
    expect(gateFor('PUBLIC', `${GAME_SITE_PATH}/nothing`)).toBe('CLIENT_SESSION');
    expect(gateFor('CLIENT', GAME_SITE_PATH)).toBe('CLIENT_SESSION');
    // A match's page is the public domain's alone: on the app's host the path is the workspace's, behind a session.
    expect(gateFor('CLIENT', match)).toBe('CLIENT_SESSION');
    // Two segments or more: never a desk's handle. The Hinglish guide's name is kept from desks like every guide's.
    expect(deskHandleOfPath(GAME_PATH)).toBeNull();
    expect(isReservedHandle('cricket-game-khelo')).toBe(true);
  });

  it('keeps every site page’s name out of the desks’ reach', () => {
    for (const path of SITE_PATHS.filter((p) => p !== '/')) expect(isReservedHandle(path.slice(1)), path).toBe(true);
  });

  it('answers liveness and readiness on every host, and guards the one that carries figures', () => {
    for (const surface of ['OPERATOR', 'CLIENT', 'PUBLIC'] as const) {
      expect(gateFor(surface, '/api/health/live'), surface).toBe('PUBLIC');
      expect(gateFor(surface, '/api/health/ready'), surface).toBe('PUBLIC');
      // `status` carries capacity, holds and scanner lag. It is never public; on the desk host the route
      // authenticates itself (token or operator session), and on the others it is behind a client session.
      expect(gateFor(surface, '/api/health/status'), surface).not.toBe('PUBLIC');
      expect(gateFor(surface, '/api/health/metrics'), surface).not.toBe('PUBLIC');
    }
    expect(gateFor('OPERATOR', '/api/health/status')).toBe('MONITORING');
    expect(gateFor('OPERATOR', '/api/health/metrics')).toBe('MONITORING');
    expect(gateFor('CLIENT', '/api/health/status')).toBe('CLIENT_SESSION');
    expect(gateFor('PUBLIC', '/api/health/metrics')).toBe('CLIENT_SESSION');
  });

  it('answers the crawler files on every host without a session', () => {
    // A private app that replies 401 to robots.txt has told the crawler nothing, and nothing is not "do not
    // index me". Each handler decides what to say from the host; neither answer contains a business fact.
    for (const surface of ['OPERATOR', 'CLIENT', 'PUBLIC'] as const) {
      expect(gateFor(surface, '/robots.txt'), surface).toBe('PUBLIC');
      expect(gateFor(surface, '/sitemap.xml'), surface).toBe('PUBLIC');
      expect(gateFor(surface, '/llms.txt'), surface).toBe('PUBLIC');
    }
  });

  it('tells three surfaces apart on one address when the configured hosts carry ports', () => {
    // One machine, three ports: the shape a harness has, and the reason a configured port is compared.
    const local = { deskHost: '127.0.0.1:3220', appHost: '127.0.0.1:3221', publicHost: '127.0.0.1:3222' };
    expect(surfaceForHost('127.0.0.1:3220', local)).toBe('OPERATOR');
    expect(surfaceForHost('127.0.0.1:3221', local)).toBe('CLIENT');
    expect(surfaceForHost('127.0.0.1:3222', local)).toBe('PUBLIC');
    // An unknown port is not the desk, and must not inherit the desk's surface.
    expect(surfaceForHost('127.0.0.1:3999', local)).toBe('PUBLIC');
    expect(surfaceForHost('127.0.0.1', local)).toBe('PUBLIC');
  });

  it('keeps a port-less configured host matching every port, as a deployment behind a load balancer needs', () => {
    expect(surfaceForHost('desk.inrp2p.com', hosts)).toBe('OPERATOR');
    expect(surfaceForHost('desk.inrp2p.com:8443', hosts)).toBe('OPERATOR');
    expect(surfaceForHost('', hosts)).toBe('PUBLIC');
  });
});
