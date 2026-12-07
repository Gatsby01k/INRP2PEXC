import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getRuntime } from '../../../../server/runtime.ts';
import { surfaceForHost } from '../../../../server/surface.ts';

/** The game's public pages are the public domain's: on the app's host or the desk's this inside is not a page. */
export async function onPublicHost(): Promise<void> {
  if (surfaceForHost((await headers()).get('host'), getRuntime().hosts) !== 'PUBLIC') notFound();
}
