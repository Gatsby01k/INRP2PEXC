'use client';

import { useSyncExternalStore } from 'react';
import './globals.css';
import { Closed, closed } from '../components/window/Closed.tsx';
import wide from '../components/window/img/shut-sorry-wide.webp';
import phone from '../components/window/img/shut-sorry.webp';
import { SERVER_ERROR, SERVER_ERROR_WORDS } from '../content/errors.ts';
import { HTML_LANG, LANG_COOKIE, type Lang, isLang } from '../i18n/lang.ts';

const never = () => () => {};
/** The language chosen before, read where the page is drawn: nothing on the server is left to ask. */
const chosen = (): Lang => {
  const kept = document.cookie.split('; ').find((c) => c.startsWith(`${LANG_COOKIE}=`))?.slice(LANG_COOKIE.length + 1);
  return isLang(kept) ? kept : 'en';
};

/**
 * The last line under every page: a failure nothing nearer caught — a page that threw while drawing, a script that broke
 * in an old browser — gets this, a window with its shutter down, instead of the framework's "Application error" on a
 * white page. It replaces the root layout while it shows, so it brings its own document. One key loads the page again,
 * which is what a person would do anyway; the line under it goes home. The error itself is already in the browser's
 * console and, for the server, in the function's log — nothing about it is shown here.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const lang = useSyncExternalStore(never, chosen, () => 'en' as const);
  const x = SERVER_ERROR_WORDS[lang];
  return (
    <html lang={HTML_LANG[lang]}>
      <head>
        <title>{`${SERVER_ERROR.title} | ${SERVER_ERROR.brand}`}</title>
        <meta name="robots" content="noindex" />
      </head>
      <body>
        <Closed lang={lang} brand={SERVER_ERROR.brand} picture={{ phone, wide, alt: '' }} title={x.heading} body={x.body}>
          <button
            type="button"
            className={closed.key}
            onClick={() => {
              // A fresh load, not only a re-render: what failed may have been a script this page no longer has.
              if (typeof window !== 'undefined') window.location.reload();
              else reset();
            }}
          >
            {x.retry}
          </button>
          <a href="/" className={closed.more}>
            {x.home}
          </a>
        </Closed>
      </body>
    </html>
  );
}
