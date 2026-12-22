import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Closed, closed } from '../components/window/Closed.tsx';
import wide from '../components/window/img/shut-turn-wide.webp';
import phone from '../components/window/img/shut-turn.webp';
import { NOT_FOUND, SITE_NAME, pageForPath } from '../content/site.ts';
import { SHUT_WORDS } from '../content/window/shut.ts';
import { currentLang } from '../i18n/server.ts';
import { hostConfig } from '../server/hosts.ts';
import { TRADERS_PATH, surfaceForHost } from '../server/surface.ts';

export const metadata: Metadata = {
  title: `${NOT_FOUND.title} | ${SITE_NAME}`,
  robots: { index: false, follow: true },
};

/**
 * Every address nothing answers — a mistyped path, a retired page, a desk handle nobody holds — on every host, instead of
 * the framework's bare line: a window with its shutter down, what happened, and the ways back. On the public site it also
 * offers the guides people most often came for; on the app's and the desk's hosts, only the way back to their start.
 */
export default async function NotFound() {
  const [host, lang] = await Promise.all([headers(), currentLang()]);
  const surface = surfaceForHost(host.get('host'), hostConfig());
  const x = SHUT_WORDS[lang];
  const site = surface === 'PUBLIC';
  const guides = site ? NOT_FOUND.guidePaths.flatMap((path) => (pageForPath(path) ? [{ path, label: pageForPath(path)!.h1 }] : [])) : [];
  return (
    <Closed
      lang={lang}
      brand={SITE_NAME}
      picture={{ phone, wide, alt: NOT_FOUND.eyebrow }}
      title={x.heading}
      body={x.body}
      beside={
        guides.length > 0 ? (
          <nav className={closed.beside} aria-label={x.guides}>
            <p>{x.guides}</p>
            <ul lang="en">
              {guides.map((g) => (
                <li key={g.path}>
                  <a href={g.path}>{g.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null
      }
    >
      <a href="/" className={closed.key}>
        {site ? x.home : x.back}
      </a>
      {site ? (
        <a href={TRADERS_PATH} className={closed.more}>
          {x.traders}
        </a>
      ) : null}
    </Closed>
  );
}
