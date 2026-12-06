import { headers } from 'next/headers';
import { hostConfig } from '../../server/hosts.ts';
import { publicOrigin } from '../../server/site.ts';
import { MARKET_RATE_PATH, GAME_PATH, surfaceForHost } from '../../server/surface.ts';

export const dynamic = 'force-dynamic';

/**
 * `robots.txt`, answered per surface.
 *
 * Three hosts share one build, so this file cannot be a static asset: what it must say depends entirely on
 * which host asked. The desk and the client app are private and say so; the public site invites crawling and
 * names its sitemap. Getting this backwards is how a private app ends up in a search index, so the answer is
 * computed from the host rather than from a file somebody has to remember to change.
 *
 * `Disallow: /` is a request, not a control. The desk host refuses every path without an operator session and
 * the client host without a client session; this only stops a well-behaved crawler wasting its time and ours.
 */
export async function GET() {
  const surface = surfaceForHost((await headers()).get('host'), hostConfig());
  if (surface !== 'PUBLIC') {
    // The one thing on the app's host meant to travel (ADR 0048): a link to beat an innings, which a messenger reads
    // for its card. Its pages ask not to be indexed; the rest of the host is private.
    const game = surface === 'CLIENT' ? `Allow: ${GAME_PATH}\n` : '';
    return new Response(`User-agent: *\n${game}Disallow: /\n`, {
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const origin = await publicOrigin();
  const body = [
    'User-agent: *',
    'Allow: /',
    // A quote link is private to whoever was sent it. It is already `noindex`, and it is also asked for here,
    // because the two mechanisms fail in different ways and a private price is worth both.
    'Disallow: /q/',
    // A deal link the same: private to the client it was sent to, `noindex` on the page, and asked for here too.
    'Disallow: /d/',
    // The site's endpoints are not pages. A crawler finds their addresses in the pages' scripts and asks for them;
    // the ones that need a session or a method other than GET answer 401 or 405, which Search Console then lists as
    // pages it could not index. Asked not to. The market rate stays open: the pages fetch it to draw the figures a
    // crawler renders, and the longer rule wins over the shorter.
    'Disallow: /api/',
    `Allow: ${MARKET_RATE_PATH}`,
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(body, {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
