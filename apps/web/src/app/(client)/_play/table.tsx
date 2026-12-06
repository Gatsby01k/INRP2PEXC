'use client';

import { type FormEvent, useCallback, useRef, useState } from 'react';
import type { NameBatterResult } from '@inrp2p/robot';
import { dayLabel } from '@inrp2p/robot/super-over';
import { type PlayPosted, claimInningsAction, nameBatterAction, postInningsAction } from '../../../server/actions/play.ts';
import type { Played } from './engine.ts';
import { carryHref, newClaim, readClaims, writeClaims } from './kept.ts';
import s from './table.module.css';

/**
 * SuperCricket's day table (ADR 0048), as the game sees it: an innings ends, it is posted as its swings, and what the table
 * answers — where it stands, who wears the cap, the one step that puts a name to it — lies on the sheet under the runs.
 * The page and the Exchange's waiting stage both play this way; the server counts every run again.
 */

// ── Innings kept for whoever plays without an account ──────────────────────────────────────────────────────────────

/**
 * Once signed in: the innings this browser played without an account become the person's, and the browser forgets
 * them. Returns how many did; when the server could not be asked, they are kept for the next time.
 */
export async function claimKeptInnings(): Promise<number> {
  const kept = readClaims();
  if (kept.length === 0) return 0;
  try {
    const out = await claimInningsAction({ claims: kept.map(({ ref, claim }) => ({ ref, claim })) });
    if (!out.ok) return 0;
    const sent = new Set(kept.map((k) => k.ref));
    writeClaims(readClaims().filter((k) => !sent.has(k.ref)));
    return out.result.claimed;
  } catch {
    return 0;
  }
}

// ── Posting an innings ─────────────────────────────────────────────────────────────────────────────────────────────

export type Posting =
  | { readonly state: 'posting'; readonly ref: string; readonly runs: number; readonly day: string }
  | { readonly state: 'failed'; readonly ref: string; readonly runs: number; readonly day: string }
  | { readonly state: 'posted'; readonly ref: string; readonly runs: number; readonly day: string; readonly posted: PlayPosted };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Each innings the game tells is posted for the day whose balls it was bowled; the answer is kept for the sheet. Only the
 * last innings' answer is shown: one that comes late for an innings already replaced is dropped.
 */
export function useDayTable({ answers }: { readonly answers?: string | null | undefined } = {}) {
  const [posting, setPosting] = useState<Posting | null>(null);
  const latest = useRef<string | null>(null);

  const tell = useCallback(
    (played: Played, day: string, side?: string | undefined) => {
      const ref = crypto.randomUUID();
      latest.current = ref;
      const claim = newClaim();
      // Kept before it is sent: a page closed while the answer is on its way still has it to claim.
      writeClaims([...readClaims(), { ref, claim, day }]);
      setPosting({ state: 'posting', ref, runs: played.runs, day });
      void (async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const out = await postInningsAction({ ref, day, taps: [...played.taps], answers: answers ?? null, claim, side: side ?? null });
            if (latest.current !== ref) return;
            if (out.ok) {
              // On an account it needs no claiming.
              if (out.result.signedIn) writeClaims(readClaims().filter((k) => k.ref !== ref));
              setPosting({ state: 'posted', ref, runs: played.runs, day, posted: out.result });
              return;
            }
            if (out.code !== 'INTERNAL') break;
          } catch {
            // The connection dropped: tried again, a moment later.
          }
          await pause(1200 * attempt);
          if (latest.current !== ref) return;
        }
        setPosting({ state: 'failed', ref, runs: played.runs, day });
      })();
    },
    [answers],
  );

  /** The person named themselves: the sheet shows the table with their name on it. */
  const named = useCallback((r: NameBatterResult) => {
    setPosting((p) => (p?.state === 'posted' ? { ...p, posted: { ...p.posted, name: r.name, result: p.posted.result && r.standing ? { ...p.posted.result, standing: r.standing } : p.posted.result } } : p));
  }, []);

  return { posting, tell, named };
}

// ── Sending it to a friend ─────────────────────────────────────────────────────────────────────────────────────────

/** What a friend is sent: the runs, the balls they were made on, the rate of the day, and the link to bat the same. */
export function challengeWords({ runs, day, today, rate }: { readonly runs: number; readonly day: string; readonly today: string; readonly rate: string | null }): string {
  const balls = day === today ? 'today’s balls' : `the balls of ${dayLabel(day)}`;
  return [`I made ${runs} on ${balls} in SuperCricket with Bhai. Beat it.`, rate ? `USDT to INR today: ₹${rate}.` : null].filter(Boolean).join(' ');
}

/** The phone's own share sheet where there is one; elsewhere the words and the link are copied. */
export async function sendChallenge(text: string, url: string): Promise<'shared' | 'copied' | 'none'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'SuperCricket with Bhai', text, url });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'none';
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return 'copied';
  } catch {
    return 'none';
  }
}

// ── What the table made of it ──────────────────────────────────────────────────────────────────────────────────────

/** The Orange Cap, as the table draws it. */
export function CapIcon({ className }: { readonly className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M2.5 21C2.5 13.8 7.3 8.6 13.2 8.6S23.9 13.8 23.9 21Z" fill="#f04e23" />
      <path d="M2.5 21C2.5 13.8 7.3 8.6 13.2 8.6c.9 0 1.8.1 2.6.4-4.3 1.8-7 6.6-7 12Z" fill="#ff8a5c" />
      <path d="M13.2 9.5c2.3 3 3.4 6.8 3.4 11.5" stroke="#b93814" strokeWidth="1" fill="none" opacity=".55" />
      <path d="M12 21h12.2c3.6 0 6.8.9 6.8 2.3 0 .9-.9 1.6-2.4 1.6H13.4c-.8 0-1.4-.6-1.4-1.4Z" fill="#b93814" />
      <path d="M2.5 21H13v2.4c0 .8-.6 1.4-1.4 1.4H3.9c-.8 0-1.4-.6-1.4-1.4Z" fill="#d6441b" />
      <circle cx="13.2" cy="8.4" r="1.5" fill="#b93814" />
    </svg>
  );
}

/** How the innings compares with the one a friend's link asked to beat. */
function versus(runs: number, c: { readonly name: string | null; readonly runs: number }): string {
  const theirs = c.name ? `${c.name}’s ${c.runs}` : `${c.runs}`;
  if (runs > c.runs) return `You beat ${theirs}`;
  if (runs === c.runs) return `Level with ${theirs}`;
  return `${c.runs - runs} short of ${theirs}`;
}

/**
 * The card under the runs: what today's table made of the innings — the cap, the place, or the one thing that puts it
 * there (a name, a sign-in) — and, for an innings played to beat a friend's, how it went against theirs.
 */
export function TableLine(props: {
  readonly posting: Posting | null;
  readonly challenge?: { readonly name: string | null; readonly runs: number } | null | undefined;
  /** Where signing in starts, coming back to this page — on another host, with this browser's innings carried along. */
  readonly signIn: string;
  readonly onNamed: (r: NameBatterResult) => void;
  /** A side's name, on a day its runs are counted aloud (a match day, ADR 0050); left out, the line is not said. */
  readonly sideName?: ((side: string) => string | null) | undefined;
}) {
  const card = TableCard(props);
  const { posting, sideName } = props;
  const fans = posting?.state === 'posted' ? posting.posted.result?.side : null;
  const name = fans && sideName ? sideName(fans.side) : null;
  if (!fans || !name) return card;
  return (
    <>
      {card}
      <p className={s.fans}>
        <b>+{posting!.runs}</b> for {name} · {name} fans {fans.runs.toLocaleString('en-IN')} runs today
      </p>
    </>
  );
}

function TableCard({
  posting,
  challenge,
  signIn,
  onNamed,
}: {
  readonly posting: Posting | null;
  readonly challenge?: { readonly name: string | null; readonly runs: number } | null | undefined;
  readonly signIn: string;
  readonly onNamed: (r: NameBatterResult) => void;
}) {
  if (!posting) return null;
  const head = challenge ? <p className={s.versus}>{versus(posting.runs, challenge)}</p> : null;
  if (posting.state !== 'posted') {
    return (
      <div className={s.card} data-quiet="">
        <div className={s.words}>
          {head}
          <p className={s.sub}>{posting.state === 'posting' ? 'Putting it on today’s table…' : 'The table didn’t answer this time. Your next innings goes up as usual.'}</p>
        </div>
      </div>
    );
  }
  const { posted } = posting;
  const r = posted.result;
  const st = r?.innings.counts ? r.standing : null;
  if (!st || (posted.name && !st.named)) {
    return head ? (
      <div className={s.card}>
        <div className={s.words}>{head}</div>
      </div>
    ) : null;
  }
  if (posted.signedIn && posted.name) {
    const mine = st.cap?.mine ?? false;
    const title = mine ? (st.tookCap ? 'You took the Orange Cap' : 'The Orange Cap is yours') : `#${st.place} of ${st.players} today`;
    const sub = mine
      ? st.players > 1
        ? `Top of ${st.players} today`
        : 'First on today’s table'
      : posting.runs < st.best
        ? `Your best today ${st.best}${st.cap ? ` · ${st.cap.name} has the cap with ${st.cap.runs}` : ''}`
        : st.cap
          ? `${st.cap.name} wears the cap with ${st.cap.runs}`
          : '';
    return (
      <div className={s.card} data-cap={mine ? '' : undefined}>
        {mine ? <CapIcon className={s.cap} /> : null}
        <div className={s.words}>
          {head}
          <p className={s.title}>{title}</p>
          {sub ? <p className={s.sub}>{sub}</p> : null}
        </div>
      </div>
    );
  }
  const would = `#${st.place} of ${st.players + 1} today`;
  if (posted.signedIn) {
    return (
      <div className={s.card} data-form="">
        <div className={s.words}>
          {head}
          <p className={s.title}>{would}</p>
          <NameForm suggestion={posted.suggestion} onNamed={onNamed} />
        </div>
      </div>
    );
  }
  return (
    <div className={s.card}>
      <div className={s.words}>
        {head}
        <p className={s.title}>{would}</p>
        <p className={s.sub}>Sign in to put your name on it.</p>
      </div>
      <a
        className={s.pill}
        href={signIn}
        onClick={(e) => {
          e.currentTarget.href = carryHref(signIn);
        }}
      >
        Sign in
      </a>
    </div>
  );
}

/** The name a person stands on the tables under: offered from their account, theirs to change. */
export function NameForm({ suggestion, onNamed, label = 'Your name on the table' }: { readonly suggestion: string; readonly onNamed: (r: NameBatterResult) => void; readonly label?: string }) {
  const [value, setValue] = useState(suggestion);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = await nameBatterAction({ name: value });
      if (out.ok) onNamed(out.result);
      else setError(out.message);
    } catch {
      setError('That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className={s.form} onSubmit={submit}>
      <input
        className={s.input}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label={label}
        placeholder={label}
        maxLength={16}
        autoComplete="nickname"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        aria-invalid={error ? true : undefined}
      />
      <button type="submit" className={s.save} disabled={busy || value.trim().length < 2}>
        {busy ? 'Saving' : 'Save'}
      </button>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
