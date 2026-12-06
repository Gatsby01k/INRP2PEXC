'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NameBatterResult } from '@inrp2p/robot';
import { dayOf, daySeed, scamsOn } from '@inrp2p/robot/super-over';
import { MARKET_RATE_PATH } from '../../../server/surface.ts';
import type { Bowling, Played } from './engine.ts';
import { KITS, type KitId } from './kits.ts';
import { matchOn, prizeLine } from './match.ts';
import SuperOver, { type Arrival, type Gone } from './SuperOver.tsx';
import { TableLine, challengeWords, sendChallenge, useDayTable } from './table.tsx';

/** A friend's innings to beat: the balls of its day, and the runs to beat on them. */
export interface Answering {
  readonly code: string;
  readonly day: string;
  readonly name: string | null;
  readonly runs: number;
}

export interface DayGameProps {
  /** The wait, as its stage's chip says it; null where nothing is waited for (the game's own page). */
  readonly search: string | null;
  /** Bhai's word under Play: what stops the game, or what the day's balls are. */
  readonly promise: string;
  /** The line over the game's name before an innings. */
  readonly intro?: string | undefined;
  /** What came for the person while they played: the game makes way for it. */
  readonly arrival: Arrival | null;
  /** What the game says when what came went again before the person answered. */
  readonly gone?: Gone | undefined;
  readonly onMove: () => void;
  readonly onClose: () => void;
  /** The server's clock when the page was drawn: the day's balls are India's day by that clock, not the phone's. */
  readonly serverNow: number;
  /** The day the page's own table is: the balls are never an earlier one's. */
  readonly floor?: string | undefined;
  /** A friend's innings to beat. */
  readonly challenge?: Answering | null | undefined;
  /** Where signing in starts, coming back to this page: for somebody who plays without an account. */
  readonly signIn?: string | undefined;
  /** USDT to INR for the line sent with a challenge; left out, it is read from the market when the game opens. */
  readonly rate?: string | null | undefined;
  /** Something went on the day's table (an innings, a name): the page reads the table again once the game closes. */
  readonly onTable?: (() => void) | undefined;
  /** The person put a name to their innings. */
  readonly onNamed?: ((name: string) => void) | undefined;
  /** The side chosen on the way in (the home page's card), over the one this phone kept. */
  readonly side?: KitId | undefined;
}

/** A rate as the challenge says it: two decimals. */
const rupees = (v: string | null | undefined): string | null => (v && Number.isFinite(Number(v)) ? Number(v).toFixed(2) : null);

/**
 * SuperCricket on the day's balls (ADR 0048), wherever it is played — its own page, a request's wait, a deal's wait. The
 * balls are the India day's by the server's clock (or a friend's innings' day), every innings goes to the day's table as
 * its swings, what the table answers lies under the runs, and a posted innings can be sent to a friend to beat.
 *
 * The game, the table and the sharing travel together in one piece of code that is fetched only when somebody asks to
 * play (`PlayStrip`), so a page with a way in to the game carries a button and nothing more.
 */
export default function DayGame({ search, promise, intro, arrival, gone, onMove, onClose, serverNow, floor, challenge = null, signIn = '/sign-in', rate, onTable, onNamed, side }: DayGameProps) {
  const { posting, tell, named } = useDayTable({ answers: challenge?.code ?? null });
  const [copied, setCopied] = useState(false);

  // The page's clock against the server's, so a phone set wrong — or a page left open past midnight — bats India's day.
  const skew = useRef(0);
  useEffect(() => {
    skew.current = serverNow - Date.now();
  }, [serverNow]);
  const today = useCallback(() => {
    const now = dayOf(Date.now() + skew.current);
    return floor && floor > now ? floor : now;
  }, [floor]);
  const day = useRef(challenge?.day ?? floor ?? dayOf(serverNow));
  const bowling = useCallback((): Bowling => {
    if (!challenge) day.current = today();
    return { seed: daySeed(day.current), scams: scamsOn(day.current) };
  }, [challenge, today]);
  // What the intro promises, by the day the page was made for: a page left open into the first day of scams meets its
  // first one in the second over, alone and with Bhai's warning, as everybody does.
  const opening = dayOf(serverNow);
  const pageDay = challenge?.day ?? (floor && floor > opening ? floor : opening);
  const scams = scamsOn(pageDay);
  // India's match on that day, if it plays one: the sides and the ground are the match's, and on the game's own page
  // (nothing waited for) Bhai's word under Play is the day's prize (ADR 0050).
  const match = matchOn(pageDay);

  // The rate for a challenge is read while the person bats: a share sheet must open on the tap itself, not after a fetch.
  const [market, setMarket] = useState<string | null>(null);
  const given = rate !== undefined;
  useEffect(() => {
    if (given) return;
    let alive = true;
    fetch(MARKET_RATE_PATH, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? (r.json() as Promise<{ SELL_USDT?: string | null }>) : null))
      .then((m) => {
        if (alive) setMarket(rupees(m?.SELL_USDT));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [given]);
  const line = given ? rate : market;

  const told = useRef(onTable);
  told.current = onTable;
  const onInnings = useCallback(
    (played: Played, side: KitId) => {
      setCopied(false);
      tell(played, day.current, side);
      told.current?.();
    },
    [tell],
  );
  // On a match day the sheet says what the innings added to its side's runs of the day.
  const matchDay = match !== null;
  const sideName = useMemo(() => (matchDay ? (id: string) => (id in KITS ? KITS[id as KitId].name : null) : undefined), [matchDay]);

  const onNamedLine = useCallback(
    (r: NameBatterResult) => {
      named(r);
      onNamed?.(r.name);
      told.current?.();
    },
    [named, onNamed],
  );

  // Made again only when what it says or sends changes: the sheet is measured again each time it is (`SuperOver`).
  const code = posting?.state === 'posted' ? (posting.posted.result?.innings.code ?? null) : null;
  const runs = posting?.runs ?? 0;
  const played = posting?.day ?? '';
  const share = useMemo(
    () =>
      code
        ? {
            label: copied ? 'Link copied' : 'Challenge',
            onShare: () => {
              const text = challengeWords({ runs, day: played, today: today(), rate: line });
              void sendChallenge(text, `${window.location.origin}/supercricket/c/${code}`).then((how) => {
                if (how === 'copied') setCopied(true);
              });
            },
          }
        : null,
    [code, copied, runs, played, today, line],
  );

  return (
    <SuperOver
      search={search}
      promise={match?.prize && search === null ? prizeLine(match.prize) : promise}
      arrival={arrival}
      gone={gone}
      onMove={onMove}
      onClose={onClose}
      bowling={bowling}
      scams={scams}
      match={match}
      side={side}
      intro={match ? `India v ${KITS[match.rival].name} · ${match.name}` : intro}
      onInnings={onInnings}
      result={<TableLine posting={posting} challenge={challenge ? { name: challenge.name, runs: challenge.runs } : null} signIn={signIn} onNamed={onNamedLine} sideName={sideName} />}
      resultKey={posting ? `${posting.ref}:${posting.state}:${posting.state === 'posted' ? (posting.posted.name ?? '') : ''}` : ''}
      share={share}
    />
  );
}
