'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { type BeaconPage, report } from '../../../components/acquisition-beacon.ts';
import { DESK_NAME_PARAM, DESK_NAME_PATH, type DeskNameAnswer, type NameClaimCopy, deskNameOf, isDeskName } from '../../../components/desk-name.ts';
import styles from './name-claim.module.css';

interface Answer {
  readonly name: string;
  readonly state: DeskNameAnswer | null;
  readonly suggestion: string | null;
}

/**
 * The claim field (ADR 0052): a visitor types the name their clients know them by and sees, before signing in to
 * anything, whether `inrp2p.com/<name>` is free for their exchange — and which number the next desk to open gets.
 *
 * It holds nothing: the page says so, and the name becomes theirs when their desk opens. What it does is carry the name
 * forward: every way in around it (`a[data-cta]` inside the page's `[data-traders-page]`, or the nearest
 * `[data-name-scope]`) gains it. On the trader page that is the sign-in (`?name=`), and the desk's own form offers it back;
 * elsewhere (`go`) the section's own button leads to the trader page with the name, which carries the visitor's campaign
 * on from there. There is one button either way. The server learns that a name was tried and whether it was free, never
 * the name.
 */
export function NameClaim({
  copy,
  host,
  page,
  placement,
  go,
  tone = 'paper',
}: {
  copy: NameClaimCopy;
  /** The public site's own host, as the address is written: `inrp2p.com`. */
  host: string;
  page: BeaconPage;
  placement: string;
  /** Where the section's way in leads once a name is free, with the name. Without it each way in keeps its address and gains the name. */
  go?: string;
  /** What it stands on: the page's paper, or the orange field. */
  tone?: 'paper' | 'field';
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const reported = useRef(new Set<string>());
  const name = deskNameOf(typed);
  const current = answer && answer.name === name ? answer : null;
  const free = current?.state === 'FREE';

  // A personal link names the address it was written for (`?name=`): the field opens on it, and checks it.
  useEffect(() => {
    const named = deskNameOf(new URLSearchParams(window.location.search).get(DESK_NAME_PARAM) ?? '');
    if (named) setTyped(named);
  }, []);

  // The number alone, once the page is at rest: it is a line of text, never worth a moment of the first paint.
  useEffect(() => {
    const ask = () =>
      fetch(DESK_NAME_PATH)
        .then((r) => (r.ok ? r.json() : null))
        .then((b: { next?: unknown } | null) => (typeof b?.next === 'number' ? setNext(b.next) : undefined))
        .catch(() => undefined);
    const timer = window.setTimeout(ask, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  // Ask a moment after the typing stops; an answer for a name that is no longer in the field is dropped.
  useEffect(() => {
    setFailed(false);
    if (!isDeskName(name)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`${DESK_NAME_PATH}?${DESK_NAME_PARAM}=${encodeURIComponent(name)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((b: { name?: unknown; state?: unknown; suggestion?: unknown; next?: unknown }) => {
          if (b.name !== name) return;
          const state = b.state === 'FREE' || b.state === 'TAKEN' || b.state === 'RESERVED' || b.state === 'INVALID' ? b.state : null;
          setAnswer({ name, state, suggestion: typeof b.suggestion === 'string' ? b.suggestion : null });
          if (typeof b.next === 'number') setNext(b.next);
          const key = state === 'FREE' ? 'free' : state === 'TAKEN' || state === 'RESERVED' ? 'taken' : null;
          if (key && !reported.current.has(key)) {
            reported.current.add(key);
            report(page, 'NAME', { placement: `${placement}_${key}` });
          }
        })
        .catch((e: unknown) => {
          if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true);
        });
    }, 320);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [name, page, placement]);

  const goHref = (() => {
    if (!go || !free) return null;
    const [path, query = ''] = go.split('?');
    const params = new URLSearchParams(query);
    params.set(DESK_NAME_PARAM, name);
    return `${path}?${params.toString()}`;
  })();

  // The name rides on the ways in around the field: each keeps what it already carries and gains the name — or, with
  // `go`, leads there with it while the name is free and goes back to its own address when it is not.
  useEffect(() => {
    const scope = root.current?.closest<HTMLElement>('[data-name-scope], [data-traders-page]');
    if (!scope) return;
    const links = [...scope.querySelectorAll<HTMLAnchorElement>('a[data-cta]')];
    for (const a of links) {
      if (go) {
        a.dataset.ownHref ??= a.getAttribute('href') ?? '';
        a.setAttribute('href', goHref ?? a.dataset.ownHref);
        continue;
      }
      try {
        const to = new URL(a.href);
        if (free) to.searchParams.set(DESK_NAME_PARAM, name);
        else to.searchParams.delete(DESK_NAME_PARAM);
        a.href = to.toString();
      } catch {
        // A link that is not an address keeps what it has.
      }
    }
    if (!goHref) return;
    // The trader page reports its own buttons; a section elsewhere reports the press here, once it carries a name.
    const pressed = () => report(page, 'CTA', { placement });
    for (const a of links) a.addEventListener('click', pressed);
    return () => {
      for (const a of links) a.removeEventListener('click', pressed);
    };
  }, [free, name, go, goHref, page, placement]);

  const address = `${host}/${name}`;
  const enter = () => {
    if (!free) return;
    const scope = root.current?.closest<HTMLElement>('[data-name-scope], [data-traders-page]');
    (scope?.querySelector<HTMLAnchorElement>('a[data-cta="hero"]') ?? scope?.querySelector<HTMLAnchorElement>('a[data-cta]'))?.click();
  };

  const state: 'idle' | 'checking' | 'free' | 'taken' | 'invalid' | 'failed' =
    typed.trim() === ''
      ? 'idle'
      : !isDeskName(name)
        ? 'invalid'
        : failed
          ? 'failed'
          : !current || current.state === null
            ? 'checking'
            : current.state === 'FREE'
              ? 'free'
              : current.state === 'INVALID'
                ? 'invalid'
                : 'taken';

  return (
    <div ref={root} className={styles.claim} data-tone={tone} data-state={state} data-name-claim="">
      <div className={styles.top}>
        <label className={styles.label} htmlFor={id}>
          <span className={styles.node} aria-hidden="true" />
          {copy.label}
        </label>
        {/* The number arrives a moment after the page: the row keeps its height, so nothing moves when it does. */}
        {next ? (
          <span className={styles.next}>
            {copy.next.lead}
            {next} {copy.next.tail}
          </span>
        ) : null}
      </div>
      <div className={styles.plate}>
        <span className={styles.host} aria-hidden="true">
          {host}/
        </span>
        <input
          id={id}
          className={styles.input}
          value={typed}
          onChange={(e) => setTyped(e.target.value.slice(0, 40))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') enter();
          }}
          placeholder={copy.placeholder}
          aria-label={copy.field}
          aria-describedby={`${id}-hint ${id}-note`}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={40}
        />
        {state === 'free' || state === 'taken' ? (
          <span className={styles.state} data-is={state}>
            {copy.states[state === 'free' ? 'FREE' : 'TAKEN']}
          </span>
        ) : null}
      </div>
      <span className={styles.hint} id={`${id}-hint`}>
        {copy.hint}
      </span>
      {/* Says something only once there is an answer; until then it takes no room, and the way in stays in sight. */}
      <p className={styles.note} id={`${id}-note`} aria-live="polite">
        {state === 'idle' ? null : state === 'invalid' ? (
          copy.invalid
        ) : state === 'failed' ? (
          copy.failed
        ) : state === 'checking' ? (
          copy.checking
        ) : state === 'free' ? (
          <>
            <b className={styles.address}>{address}</b> {copy.free}
          </>
        ) : (
          <>
            <b className={styles.address}>{address}</b> {current?.state === 'RESERVED' ? copy.reserved : copy.taken}{' '}
            {current?.suggestion ? (
              <button type="button" className={styles.suggest} onClick={() => setTyped(current.suggestion ?? '')}>
                {copy.tryThis} {current.suggestion}
              </button>
            ) : null}
          </>
        )}
      </p>
    </div>
  );
}
