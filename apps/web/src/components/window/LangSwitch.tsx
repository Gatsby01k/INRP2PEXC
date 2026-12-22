'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { HTML_LANG, LANGS, LANG_COOKIE, LANG_LABEL, LANG_MAX_AGE_SECONDS, type Lang } from '../../i18n/lang.ts';
import styles from './window.module.css';

/** Keeps the choice and asks the server for this same page in it; what was typed or opened on the page stays. */
function useLangChoice(): readonly [boolean, (lang: Lang) => void] {
  const router = useRouter();
  const [pending, start] = useTransition();
  return [
    pending,
    (lang) => {
      const secure = window.location.protocol === 'https:' ? '; secure' : '';
      document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${LANG_MAX_AGE_SECONDS}; samesite=lax${secure}`;
      start(() => router.refresh());
    },
  ];
}

/** English, Hindi, Hinglish: one key each, the one in use pressed. */
export function LangSwitch({ lang, label, className }: { lang: Lang; label: string; className?: string | undefined }) {
  const [pending, choose] = useLangChoice();
  return (
    <div className={`${styles.langs} ${styles.hindi} ${className ?? ''}`} role="group" aria-label={label} aria-busy={pending || undefined}>
      {LANGS.map((l) => (
        <button key={l} type="button" lang={HTML_LANG[l]} aria-pressed={l === lang} aria-label={LANG_LABEL[l].name} onClick={() => l !== lang && choose(l)}>
          {LANG_LABEL[l].short}
        </button>
      ))}
    </div>
  );
}

/** One key that says the next language, for a bar with no room for three. */
export function LangKey({ lang, label, className }: { lang: Lang; label: string; className?: string | undefined }) {
  const [pending, choose] = useLangChoice();
  const next = LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]!;
  return (
    <button type="button" className={`${styles.hindi} ${className ?? ''}`} lang={HTML_LANG[next]} aria-label={`${label}: ${LANG_LABEL[next].name}`} aria-busy={pending || undefined} onClick={() => choose(next)}>
      {LANG_LABEL[next].short}
    </button>
  );
}
