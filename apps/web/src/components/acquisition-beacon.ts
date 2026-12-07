/**
 * What a public page's browser tells the server a visitor did (ADR 0031, ADR 0052): only which thing, and where on the
 * page. Who the visitor is and which campaign brought them are read by the server from the page's own cookie, so this
 * carries no name, no address typed into a field and no figure. Fire-and-forget: nothing waits on it.
 */
export type BeaconPage = 'TRADERS' | 'PARTNERS' | 'SITE';
export type BeaconKind = 'VIEW' | 'SEGMENT' | 'CTA' | 'CONTACT' | 'FAQ' | 'NAME' | 'LEAD';

const PATH = '/api/acquisition';

export function report(page: BeaconPage, kind: BeaconKind, extra: { readonly placement?: string; readonly segment?: string } = {}): void {
  try {
    const body = JSON.stringify({ page, kind, ...extra });
    if (!navigator.sendBeacon?.(PATH, new Blob([body], { type: 'application/json' }))) {
      void fetch(PATH, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Never the visitor's problem.
  }
}
