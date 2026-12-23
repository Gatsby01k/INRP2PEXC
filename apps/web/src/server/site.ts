import 'server-only';
import { headers } from 'next/headers';
import { ONBOARDING } from '../content/site.ts';
import { hostConfig } from './hosts.ts';
import { optionalEnv } from './env.ts';

/**
 * The origin the public site is served from, used for canonical URLs, the sitemap and the structured data.
 *
 * It is taken from configuration, never from the request's own `Host` header. A canonical URL built from
 * whatever host a request arrived with is how a site ends up telling a search engine that its content also
 * lives at someone else's domain, and a sitemap built that way says the same thing to anyone who asks for it.
 */
export async function publicOrigin(): Promise<string> {
  const configured = optionalEnv('PUBLIC_BASE_URL');
  if (configured) return configured.replace(/\/+$/, '');
  const host = hostConfig().publicHost;
  // http only for a local harness, which binds a port and has no certificate; a named host is always https.
  const scheme = host.startsWith('127.0.0.1') || host.startsWith('localhost') ? 'http' : 'https';
  return `${scheme}://${host}`;
}

/**
 * What a page that may be found says to a search robot: index it, follow its links, and show its picture large. Without
 * the last, a result, and a card in Google's Discover, may carry a thumbnail of the share card or none.
 */
export const FINDABLE = { index: true, follow: true, 'max-image-preview': 'large' } as const;

/** The client app's origin, where every call to action on the public site leads. */
export function appOrigin(): string {
  const configured = optionalEnv('CLIENT_BASE_URL');
  if (configured) return configured.replace(/\/+$/, '');
  const host = hostConfig().appHost;
  const scheme = host.startsWith('127.0.0.1') || host.startsWith('localhost') ? 'http' : 'https';
  return `${scheme}://${host}`;
}

/**
 * The addresses the public site gives out: where a prospective client or partner writes to the desk
 * (`PUBLIC_DESK_EMAIL`), and where a security issue is reported (`PUBLIC_SECURITY_EMAIL`).
 *
 * Configuration rather than copy, because an address is a promise that someone reads it — and one that nobody
 * reads is worse than none. Each is published only when it is set to something shaped like an address; unset,
 * the link it would carry is simply not drawn.
 */
export interface SiteContacts {
  readonly desk: string | null;
  readonly security: string | null;
}

const ADDRESS = /^[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]+$/;

export function siteContacts(): SiteContacts {
  const address = (name: string): string | null => {
    const value = optionalEnv(name)?.trim();
    return value && ADDRESS.test(value) ? value : null;
  };
  return { desk: address('PUBLIC_DESK_EMAIL'), security: address('PUBLIC_SECURITY_EMAIL') };
}

/** A link that opens a message to a configured address, with a subject when the message has a purpose. */
export function mailto(address: string, subject?: string): string {
  return subject ? `mailto:${address}?subject=${encodeURIComponent(subject)}` : `mailto:${address}`;
}

/** Where a visitor without a client account opens one: the workspace gateway on the app host (D-17). */
export function onboardingHref(): string {
  return `${appOrigin()}${ONBOARDING.appPath}`;
}

/** The per-request CSP nonce the proxy generated, for the one inline script the site serves (its JSON-LD). */
export async function requestNonce(): Promise<string | undefined> {
  return (await headers()).get('x-inrp2p-nonce') ?? undefined;
}
