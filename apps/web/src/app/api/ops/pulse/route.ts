import { receivePulse } from '../../../../server/github-pulse.ts';
import { getRuntime } from '../../../../server/runtime.ts';
import { surfaceForHost } from '../../../../server/surface.ts';

export const dynamic = 'force-dynamic';

/**
 * GitHub's pulse for the desk's Pult (ADR 0045), on the desk host only: a workflow of this repository on main sends what
 * GitHub says about releases, pull requests and their checks, with GitHub's own OIDC token (`server/github-pulse.ts`).
 */
export async function POST(request: Request): Promise<Response> {
  const rt = getRuntime();
  if (surfaceForHost(request.headers.get('host'), rt.hosts) !== 'OPERATOR') return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return receivePulse(request, { db: rt.appDb, audience: `https://${rt.hosts.deskHost}` });
}
