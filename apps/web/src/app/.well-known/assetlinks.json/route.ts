import { appCertificates, assetLinks } from '../../../server/app-install.ts';
import { optionalEnv } from '../../../server/env.ts';

export const dynamic = 'force-dynamic';

/**
 * ADR 0035: the Digital Asset Links statement that lets the Android app open this host full-screen as its own. Android
 * fetches it when the app is installed and Google Play when the app is uploaded; the certificates are the deployment's
 * (`ANDROID_APP_CERTS`). Served on the client host only, without a session.
 */
export function GET(): Response {
  return new Response(JSON.stringify(assetLinks(appCertificates(optionalEnv('ANDROID_APP_CERTS')))), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
