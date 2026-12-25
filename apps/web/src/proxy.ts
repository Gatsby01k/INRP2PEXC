import { NextResponse, type NextRequest } from 'next/server';
import { DomainError } from '@inrp2p/kernel';
import { carriesSessionCookie } from '@inrp2p/identity/session-cookie';
import { hostConfig } from './server/hosts.ts';
import {
  type Surface, APPLE_ICON_PATH, APP_SECTION_PATH, APP_SHORT_PATH, DESK_PAGE_PREFIX, LEGACY_APPLE_ICON_PATHS, PARTNERS_PATH, PUBLIC_HOME_PATH, PUBLIC_MISSING_PATH, RETURN_PATH_HEADER, TRADERS_PAGE_PATH, TRADERS_PATH, TRADER_ENTRY_PATH, BHAI_COOKIE, GAME_PATH, deskHandleOfPath, gamePathOfSite, gameSitePathOf, inviteCodeOf, gateFor, isDeskPagePath, isGamePath, isMatchPage, isPublicSitePath, isWorkspacePath,
  safeReturnPath, surfaceForHost,
} from './server/surface.ts';
import {
  SEGMENT_PARAM, TOUCH_COOKIE, TOUCH_HEADER, TOUCH_PARAM, arrive, carry, decodeAttribution, encodeAttribution, hasSignal, referrerHost, segmentOf, touchCookieOptions, touchOf,
} from './server/acquisition.ts';
import { EXCHANGE_PATH, keptExchangePath } from './components/asked-deal.ts';
import { DESK_NAME_COOKIE, DESK_NAME_MAX_AGE_SECONDS, DESK_NAME_PARAM, isDeskName } from './components/desk-name.ts';
import { APP_VERSION_COOKIE, APP_VERSION_MAX_AGE, APP_VERSION_PARAM, launchVersion } from './components/app-runtime.ts';
import { LANG_COOKIE, LANG_HEADER, LANG_MAX_AGE_SECONDS, LANG_PARAM, type Lang, isLang } from './i18n/lang.ts';
import { contentSecurityPolicy, isHttps, securityHeaders } from './server/headers.ts';
import { authErrorResponse } from './server/http.ts';

/**
 * A fresh nonce per request. `crypto.randomUUID` is a CSPRNG and is available in the edge runtime; base64 is
 * what the CSP grammar expects. A reused nonce is the same as no nonce at all, so it is generated here — once
 * per request — and never cached, stored or derived from anything about the request.
 */
function newNonce(): string {
  return btoa(crypto.randomUUID().replaceAll('-', ''));
}

/** A page request (as opposed to an API call or a fetch for data) wants a sign-in screen, not a JSON error. */
function wantsHtml(request: NextRequest): boolean {
  return request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html') && !request.nextUrl.pathname.startsWith('/api/');
}

/**
 * Runs before every route — at the edge, in the region nearest the person, which is not where the database is. So it
 * reads no database. It classifies the host, sets the security headers and the CSP nonce, and on a host that needs a
 * session it turns away a request that carries no session cookie for that surface (to sign in, or a 401 for an API
 * call). That is a filter, not the control: every page, route handler and server action reads the session itself, next
 * to the database (`operatorContext` / `clientContext` → `requireOperatorSession` / `requireClientSession`: a live,
 * MFA-verified, non-idle session on this surface), and every command authorizes again inside its own transaction.
 *
 * It used to run that whole check here as well: five round trips to the database — one of them a write — on every
 * navigation, prefetch, refresh and action, across an ocean, before the page began.
 */
export function proxy(request: NextRequest) {
  const response = route(request);
  // ADR 0035 §2.7: a page the Android app opens keeps the app's version in a cookie of the client host — the version
  // its address says, or `0` for an app from before 1.2 — so the workspace can offer the newer file. Only this request
  // can tell: Android names the app as its referrer here, and the host's `no-referrer` drops that at the first redirect.
  const version = launchVersion(request.headers.get('referer'), request.nextUrl.searchParams);
  if (version !== null && surfaceForHost(request.headers.get('host'), hostConfig()) === 'CLIENT') {
    const https = isHttps({ proto: request.headers.get('x-forwarded-proto'), url: request.url });
    response.cookies.set(APP_VERSION_COOKIE, String(version), { sameSite: 'lax', secure: https, path: '/', maxAge: APP_VERSION_MAX_AGE });
  }
  // The language chosen on the site comes along in the link to the app (D-47), and each host keeps its own copy.
  const lang = linkedLang(request);
  if (lang && lang !== request.cookies.get(LANG_COOKIE)?.value) {
    const https = isHttps({ proto: request.headers.get('x-forwarded-proto'), url: request.url });
    response.cookies.set(LANG_COOKIE, lang, { sameSite: 'lax', secure: https, path: '/', maxAge: LANG_MAX_AGE_SECONDS });
  }
  return response;
}

/** The language a link asks for, on the two hosts that speak more than one. */
function linkedLang(request: NextRequest): Lang | null {
  const asked = request.nextUrl.searchParams.get(LANG_PARAM);
  return isLang(asked) && surfaceForHost(request.headers.get('host'), hostConfig()) !== 'OPERATOR' ? asked : null;
}

function route(request: NextRequest): NextResponse {
  const hosts = hostConfig();
  const surface = surfaceForHost(request.headers.get('host'), hosts);
  const nonce = newNonce();
  const https = isHttps({ proto: request.headers.get('x-forwarded-proto'), url: request.url });
  const headers = securityHeaders({ surface, nonce, https });
  // `/` is the desk's own page; on the client host it means the one screen a client came for. The two products
  // share a path space because they share a build, so the host decides what the root is.
  if (surface === 'CLIENT' && request.nextUrl.pathname === '/') {
    const to = request.nextUrl.clone();
    to.pathname = '/exchange';
    // The Android app opens `/` from its icon with its version (kept in a cookie by `proxy`): not part of where it lands.
    to.searchParams.delete(APP_VERSION_PARAM);
    return withHeaders(NextResponse.redirect(to), headers);
  }
  // The home-screen icon by the names older phones ask for it: the one file, on every host.
  if (LEGACY_APPLE_ICON_PATHS.has(request.nextUrl.pathname)) {
    const to = request.nextUrl.clone();
    to.pathname = APPLE_ICON_PATH;
    to.search = '';
    return withHeaders(NextResponse.rewrite(to), headers);
  }
  // `inrp2p.com/app`, the address the app is advertised at (ADR 0035): the home page, at its app section.
  if (surface === 'PUBLIC' && (request.nextUrl.pathname.toLowerCase().replace(/\/+$/, '') || '/') === APP_SHORT_PATH) {
    const to = request.nextUrl.clone();
    to.pathname = '/';
    to.hash = APP_SECTION_PATH.slice(1);
    return withHeaders(NextResponse.redirect(to, 307), headers);
  }
  // An address of the public site typed or shared with capitals (`inrp2p.com/Traders`, `/USDT-to-INR`) is the page it
  // names: one permanent hop to its one spelling, rather than a page-not-found.
  if (surface === 'PUBLIC') {
    const lower = request.nextUrl.pathname.toLowerCase();
    if (lower !== request.nextUrl.pathname && (lower === TRADERS_PATH || (lower !== PUBLIC_HOME_PATH && isPublicSitePath(lower)) || isMatchPage(lower) || deskHandleOfPath(lower))) {
      const to = request.nextUrl.clone();
      to.pathname = lower;
      return withHeaders(NextResponse.redirect(to, 308), headers);
    }
  }
  const gate = gateFor(surface, request.nextUrl.pathname);
  // A campaign's link may land on any page of the public site — the home page, a guide, a desk's page — and its visitor
  // reaches the trader page or the partner page a few pages later (ADR 0052). So an arrival that says where it came from
  // is remembered on whichever page it lands, in the same first-party cookie; a person who simply opens the site is
  // given nothing to carry. The partner page, like the trader page, always knows its visitor. Only a browser's own page
  // request, and never the inside of a rewrite — that pass would otherwise name the same visitor twice.
  const arrival =
    surface === 'PUBLIC' && wantsHtml(request) && !request.headers.get('x-inrp2p-nonce')
      ? arrivalOf(request, [hosts.publicHost, hosts.appHost, hosts.deskHost], (request.nextUrl.pathname.replace(/\/+$/, '') || '/') === PARTNERS_PATH)
      : null;
  const remembered = (response: NextResponse): NextResponse => {
    if (arrival?.changed) response.cookies.set(TOUCH_COOKIE, arrival.encoded, touchCookieOptions(https));
    return response;
  };
  // The public home page is rendered from `/home` because `/` in this build is the operator desk, and two route
  // groups cannot own one path. The rewrite keeps the URL at `/`, and `/home` itself is not in the public gate's
  // allow-list, so the page has exactly one address.
  if (surface === 'PUBLIC' && request.nextUrl.pathname === '/') {
    const to = request.nextUrl.clone();
    to.pathname = PUBLIC_HOME_PATH;
    return withHeaders(remembered(NextResponse.rewrite(to, { request: { headers: forwarded(request, surface, nonce, https) } })), headers);
  }
  // Next runs this proxy again on the rewritten path, so `/home` has to pass the gate — but only as the inside
  // of that rewrite. A request that arrives there from outside carries none of the headers the first pass set,
  // and is sent to the one address this page has. The header decides nothing about authority: `/home` is public
  // either way, so the worst a forged one achieves is the page the redirect would have delivered.
  if (surface === 'PUBLIC' && request.nextUrl.pathname === PUBLIC_HOME_PATH && !request.headers.get('x-inrp2p-nonce')) {
    const to = request.nextUrl.clone();
    to.pathname = '/';
    return withHeaders(NextResponse.redirect(to, 308), headers);
  }
  // The trader acquisition page (migration 0053): `inrp2p.com/traders` — the one address every trader campaign links to —
  // is rendered from TRADERS_PAGE_PATH, as `/` is from `/home`. Only that exact path: everything under it is still the
  // workspace's (below). The visitor's attribution — a random id, the campaign they arrived with first and last, the side
  // they came for — is read and remembered here in a first-party cookie, before the page renders; the page gets it in a
  // header, because on a first visit the cookie exists only on this response.
  if (surface === 'PUBLIC' && (request.nextUrl.pathname.replace(/\/+$/, '') || '/') === TRADERS_PATH) {
    const params = request.nextUrl.searchParams;
    const touch = touchOf(params, referrerHost(request.headers.get('referer'), [hosts.publicHost, hosts.appHost, hosts.deskHost]), Date.now());
    const { attribution, changed } = arrive(decodeAttribution(request.cookies.get(TOUCH_COOKIE)?.value), touch, segmentOf(params.get(SEGMENT_PARAM)), () => crypto.randomUUID());
    const encoded = encodeAttribution(attribution);
    const to = request.nextUrl.clone();
    to.pathname = TRADERS_PAGE_PATH;
    const inner = forwarded(request, surface, nonce, https);
    inner.set(TOUCH_HEADER, encoded);
    const response = NextResponse.rewrite(to, { request: { headers: inner } });
    if (changed) response.cookies.set(TOUCH_COOKIE, encoded, touchCookieOptions(https));
    return withHeaders(response, headers);
  }
  // As with `/home`, the inside of that rewrite is not a second address.
  if (surface === 'PUBLIC' && request.nextUrl.pathname === TRADERS_PAGE_PATH && !request.headers.get('x-inrp2p-nonce')) {
    const to = request.nextUrl.clone();
    to.pathname = TRADERS_PATH;
    return withHeaders(NextResponse.redirect(to, 308), headers);
  }
  // SuperCricket's public page and the season's matches under it (ADR 0051): `inrp2p.com/supercricket` is rendered from
  // the site's own inside, as `/` is from `/home` — the same path on the app's host is the game itself. The inside is not
  // a second address, and a path under the game's that is neither a match nor a friend's link is not a page: the site's
  // page-not-found, rather than a trip to the app's sign-in. They are pages of the public site like any other, so an
  // arrival on one is remembered (ADR 0052).
  if (surface === 'PUBLIC') {
    const path = request.nextUrl.pathname.replace(/\/+$/, '') || '/';
    const inside = gameSitePathOf(path);
    if (inside) {
      const to = request.nextUrl.clone();
      to.pathname = inside;
      return withHeaders(remembered(NextResponse.rewrite(to, { request: { headers: forwarded(request, surface, nonce, https) } })), headers);
    }
    const outside = gamePathOfSite(path);
    if (outside && !request.headers.get('x-inrp2p-nonce')) {
      const to = request.nextUrl.clone();
      to.pathname = outside;
      return withHeaders(NextResponse.redirect(to, 308), headers);
    }
    if (path.startsWith(`${GAME_PATH}/`) && !isGamePath(path) && wantsHtml(request)) {
      const to = request.nextUrl.clone();
      to.pathname = PUBLIC_MISSING_PATH;
      to.search = '';
      return withHeaders(NextResponse.rewrite(to, { request: { headers: forwarded(request, surface, nonce, https) } }), headers);
    }
  }
  // The page's calls to action bring the attribution to the trader sign-in on the app's host in its address (`?t=`): it
  // is remembered in this host's own cookie — the earlier first touch wins — and the address is cleaned of it, so what the
  // person sees, bookmarks or shares is the plain sign-in. A token that does not read as an attribution is dropped.
  // A desk name claimed on the trader page (ADR 0052, `?name=`) arrives the same way and is kept the same way — an
  // address, in a cookie of this host — until the desk's own form offers it back.
  if (
    surface === 'CLIENT' && request.method === 'GET' && request.nextUrl.pathname === TRADER_ENTRY_PATH &&
    (request.nextUrl.searchParams.has(TOUCH_PARAM) || request.nextUrl.searchParams.has(DESK_NAME_PARAM))
  ) {
    const carried = decodeAttribution(request.nextUrl.searchParams.get(TOUCH_PARAM));
    const claimed = request.nextUrl.searchParams.get(DESK_NAME_PARAM);
    const to = request.nextUrl.clone();
    to.searchParams.delete(TOUCH_PARAM);
    to.searchParams.delete(DESK_NAME_PARAM);
    const response = NextResponse.redirect(to, 307);
    if (claimed && isDeskName(claimed)) {
      response.cookies.set(DESK_NAME_COOKIE, claimed, { httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: DESK_NAME_MAX_AGE_SECONDS });
    }
    if (carried) {
      const segment = segmentOf(request.nextUrl.searchParams.get(SEGMENT_PARAM)) ?? carried.segment;
      const merged = carry(decodeAttribution(request.cookies.get(TOUCH_COOKIE)?.value), { ...carried, segment });
      response.cookies.set(TOUCH_COOKIE, encodeAttribution(merged), touchCookieOptions(https));
    }
    return withHeaders(response, headers);
  }
  // Bring a bhai (ADR 0039): `app…/b/<code>` remembers whose link brought this person — the first link wins, for 30 days —
  // and opens the sign-in. The account they open then claims it (the workspace's layout); nothing is decided here.
  if (surface === 'CLIENT' && request.method === 'GET') {
    const code = inviteCodeOf(request.nextUrl.pathname);
    if (code) {
      const to = request.nextUrl.clone();
      to.pathname = '/sign-in';
      to.search = '';
      const response = NextResponse.redirect(to, 307);
      if (!request.cookies.get(BHAI_COOKIE)) {
        response.cookies.set(BHAI_COOKIE, `${code}.${Date.now()}`, { httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: 30 * 86_400 });
      }
      return withHeaders(response, headers);
    }
  }
  // A desk's page: `inrp2p.com/<handle>` is rendered from `/public-desk/<handle>` (ADR 0020), and — as with `/home` — the
  // inside of the rewrite is not a second address: arriving there from outside is sent to the one address it has.
  if (surface === 'PUBLIC') {
    const handle = deskHandleOfPath(request.nextUrl.pathname);
    if (handle) {
      const to = request.nextUrl.clone();
      to.pathname = `${DESK_PAGE_PREFIX}/${handle}`;
      return withHeaders(remembered(NextResponse.rewrite(to, { request: { headers: forwarded(request, surface, nonce, https) } })), headers);
    }
    if (isDeskPagePath(request.nextUrl.pathname) && !request.headers.get('x-inrp2p-nonce')) {
      const to = request.nextUrl.clone();
      to.pathname = request.nextUrl.pathname.slice(DESK_PAGE_PREFIX.length);
      return withHeaders(NextResponse.redirect(to, 308), headers);
    }
  }
  const needs: Surface | null = gate === 'OPERATOR_SESSION' ? 'OPERATOR' : gate === 'CLIENT_SESSION' ? 'CLIENT' : null;
  // A person who types a workspace section on the public domain (`inrp2p.com/traders`) is looking for the workspace:
  // a page request is sent to the same path on the app's host, where their session — or the sign-in — is. Only a
  // browser's page request, only the workspace's own sections, and only to the configured app host, so it can never
  // send anyone anywhere else. API calls and any other path are still refused below.
  if (surface === 'PUBLIC' && needs && wantsHtml(request) && hosts.appHost && isWorkspacePath(request.nextUrl.pathname)) {
    const to = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, `${https ? 'https' : 'http'}://${hosts.appHost}`);
    return withHeaders(NextResponse.redirect(to, 307), headers);
  }
  // The public host never receives a session cookie (they are host-only), so a path there that would need one is
  // refused whatever the request carries. A person who typed it gets the site's own page-not-found (a 404, drawn by
  // `app/not-found.tsx`); only a call that is not a page request gets the JSON refusal.
  if (surface === 'PUBLIC' && needs && wantsHtml(request)) {
    const to = request.nextUrl.clone();
    to.pathname = PUBLIC_MISSING_PATH;
    to.search = '';
    return withHeaders(NextResponse.rewrite(to, { request: { headers: forwarded(request, surface, nonce, https) } }), headers);
  }
  if (needs && (surface === 'PUBLIC' || !carriesSessionCookie(request.headers, needs))) {
    if (surface !== 'PUBLIC' && wantsHtml(request)) {
      const to = request.nextUrl.clone();
      to.pathname = '/sign-in';
      to.search = '';
      const back = surface === 'CLIENT' ? returnPath(request) : null;
      if (back) to.searchParams.set('next', back);
      return withHeaders(NextResponse.redirect(to), headers);
    }
    return withHeaders(authErrorResponse(new DomainError('UNAUTHENTICATED')), headers);
  }
  const next = NextResponse.next({ request: { headers: forwarded(request, surface, nonce, https) } });
  return withHeaders(surface === 'PUBLIC' && isPublicSitePath(request.nextUrl.pathname) ? remembered(next) : next, headers);
}

/**
 * The touch cookie's value after an arrival on the public site, and whether it has to be written. `always` is the page
 * that keeps a visitor whatever they arrived with; on any other page an arrival that says nothing — no campaign, no
 * referral code, no ad click, no other site behind it — and has no cookie yet stays without one.
 */
function arrivalOf(request: NextRequest, ownHosts: readonly string[], always: boolean): { readonly encoded: string; readonly changed: boolean } | null {
  const params = request.nextUrl.searchParams;
  const touch = touchOf(params, referrerHost(request.headers.get('referer'), ownHosts), Date.now());
  const existing = decodeAttribution(request.cookies.get(TOUCH_COOKIE)?.value);
  if (!always && !existing && !hasSignal(touch)) return null;
  const { attribution, changed } = arrive(existing, touch, segmentOf(params.get(SEGMENT_PARAM)), () => crypto.randomUUID());
  return { encoded: encodeAttribution(attribution), changed };
}

/**
 * On the client host the person comes back where they were going — a desk's page, a deal link — once signed in
 * (SECURITY §2.3a). The Exchange itself is where sign-in lands anyway, so of its address only the deal somebody has
 * written is kept (D-52). `_rsc` is the router's own cache-busting parameter, and the Android app's version is kept by
 * `proxy`: neither is part of the address a person went to.
 */
function returnPath(request: NextRequest): string | null {
  const { pathname } = request.nextUrl;
  if (pathname === '/') return null;
  if (pathname === EXCHANGE_PATH) return keptExchangePath(request.nextUrl.searchParams);
  const search = new URLSearchParams(request.nextUrl.search);
  search.delete('_rsc');
  search.delete(APP_VERSION_PARAM);
  search.delete(LANG_PARAM);
  const query = search.toString();
  return safeReturnPath(`${pathname}${query ? `?${query}` : ''}`);
}

/**
 * The request headers the rendered page sees.
 *
 * `x-inrp2p-nonce` is how a server component reaches the nonce for the one inline script this product serves
 * (the public site's structured data). `content-security-policy` on the **request** is how Next finds the same
 * nonce and puts it on its own bootstrap scripts — without it, `strict-dynamic` would block the framework and
 * every page would render as dead HTML.
 */
function forwarded(request: NextRequest, surface: Surface, nonce: string, https: boolean): Headers {
  const headers = new Headers(request.headers);
  headers.set('x-inrp2p-nonce', nonce);
  headers.set('content-security-policy', contentSecurityPolicy({ surface, nonce, https }));
  // Only ever the proxy's own value: one a browser sent is dropped before the page can read it.
  headers.delete(RETURN_PATH_HEADER);
  // The attribution the trader page reads is the proxy's too: dropped from anything but the inside of its own rewrite.
  if (!request.headers.get('x-inrp2p-nonce')) headers.delete(TOUCH_HEADER);
  const back = surface === 'CLIENT' ? returnPath(request) : null;
  if (back) headers.set(RETURN_PATH_HEADER, back);
  // The page is answered in the link's language at once; the cookie it sets is only read from the next request on.
  headers.delete(LANG_HEADER);
  const lang = linkedLang(request);
  if (lang) headers.set(LANG_HEADER, lang);
  return headers;
}

function withHeaders(response: NextResponse, headers: Record<string, string>): NextResponse {
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
