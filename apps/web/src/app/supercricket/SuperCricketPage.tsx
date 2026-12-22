'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Board, Challenge, MyAward, MyPrizes, PrizeResult } from '@inrp2p/robot';
import { prizeAhead, prizeAt, prizeOn } from '@inrp2p/robot/prize';
import { dayLabel, scamsOn } from '@inrp2p/robot/super-over';
import { ArcLoader } from '@inrp2p/ui';
import { ROOM } from '../../components/window/over.ts';
import w from '../../components/window/window.module.css';
import { SiteTop } from '../(public)/_site/SiteTop.tsx';
import f from '../(public)/_site/site.module.css';
import { DayGame, GameBoundary, loadGame } from '../(client)/_play/PlayStrip.tsx';
import { CapIcon, NameForm, claimKeptInnings } from '../(client)/_play/table.tsx';
import { takeCarried } from '../(client)/_play/kept.ts';
import { KITS } from '../(client)/_play/kits.ts';
import { matchOn } from '../(client)/_play/match.ts';
import { claimPrizeAction } from '../../server/actions/play.ts';
import { Fans, HowLamps, PrizeRules, Roll, Row, Rows, ScoreLine, Scoreboard, Stage, Unplayed, Winners, Yesterday } from './parts.tsx';
import s from './supercricket.module.css';

export interface SuperCricketPageProps {
  /** Today's table, as the server read it. */
  readonly board: Board;
  /** The server's clock when it drew the page: the balls change at midnight in India by that clock, not the phone's. */
  readonly serverNow: number;
  readonly signedIn: boolean;
  /** The name the person stands on the tables under; null while they have none (then `suggestion`). */
  readonly name: string | null;
  readonly suggestion: string;
  /** USDT to INR at the market, for the line sent with a challenge; null when there is no fresh one. */
  readonly rate: string | null;
  /** The innings a friend's link asks to beat; null on the game's own page. */
  readonly challenge: Challenge | null;
  /** The signed-in person's prizes of the last month and the wallet one would go to (ADR 0050); null signed out. */
  readonly prizes: MyPrizes | null;
  /** Prize days of the last fortnight that the desk closed: who won, and what was sent. */
  readonly results: readonly PrizeResult[];
  /** Where signing in starts, coming back here. */
  readonly signIn: string;
  /** Where the mark goes: the Exchange for somebody signed in, the site for anybody else. */
  readonly home: string;
}

/**
 * SuperCricket's own page (ADR 0048): Bhai at his window by the ground in his match-day kit, the wicket behind him, and
 * on the slip under him who wears the Orange Cap and the one key that plays; beside it today's table on the scoreboard.
 * Anybody plays; a signed-in person's best stands on the table under their name, and the top of it wears the cap until
 * somebody makes more. A friend's link opens the same page on the balls of the innings it asks them to beat, with its
 * target in the cap's place.
 */
export function SuperCricketPage({ board, serverNow, signedIn, name, suggestion, rate, challenge, prizes, results, signIn, home }: SuperCricketPageProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The game's code arrives when it is asked for: the button says so meanwhile, and says so if it did not come.
  const [opening, setOpening] = useState<'idle' | 'opening' | 'failed'>('idle');
  const warm = () => void loadGame().catch(() => {});
  const play = () => {
    if (opening === 'opening') return;
    setOpening('opening');
    loadGame().then(
      () => {
        setOpening('idle');
        setOpen(true);
      },
      () => setOpening('failed'),
    );
  };
  const [batter, setBatter] = useState(name);
  const changed = useRef(false);

  // Signed in after playing without an account: those innings are put to the person's name, and the table read again.
  // Innings played on the home page arrive in the address (ADR 0050): kept here first, and somebody signed out who came
  // with them is on their way to the sign-in they asked for, back to this page.
  useEffect(() => {
    const carried = takeCarried();
    if (!signedIn) {
      if (carried > 0) window.location.replace(signIn);
      return;
    }
    let gone = false;
    void claimKeptInnings().then((n) => {
      if (n > 0 && !gone) router.refresh();
    });
    return () => {
      gone = true;
    };
  }, [signedIn, router, signIn]);

  const close = useCallback(() => {
    setOpen(false);
    // What was played is on the table now: the page reads it again.
    if (changed.current) {
      changed.current = false;
      router.refresh();
    }
  }, [router]);
  const onTable = useCallback(() => {
    changed.current = true;
  }, []);

  const them = challenge ? (challenge.name ?? 'A friend') : null;
  // ADR 0050: the day's prize, or the next one within a week; India's match of the day, and the next prize day's.
  const prize = prizeOn(board.day);
  const ahead = prize ? null : prizeAhead(board.day);
  const match = matchOn(board.day);
  const aheadMatch = ahead ? matchOn(ahead.day) : null;
  const shown = prize ?? ahead;
  const mine = board.me;
  const listed = board.rows.some((r) => r.me);
  const cap = board.cap;

  // The name stands whole on its line of the heading.
  const title = challenge ? `${them?.replace(/ /g, '\u00a0')} made ${challenge.runs}.` : 'SuperCricket';
  const sign = challenge ? `${them}’s innings · ${dayLabel(challenge.day)}` : match ? `India v ${KITS[match.rival].name} · ${dayLabel(board.day)}` : `Today’s balls · ${dayLabel(board.day)}`;

  return (
    <div className={`${ROOM} ${f.site}`}>
      <SiteTop brandHref={home} links={[]} linksLabel="INRP2P">
        {signedIn ? (
          <span className={f.tool}>{batter ?? 'Signed in'}</span>
        ) : (
          <a className={f.tool} href={signIn}>
            Sign in
          </a>
        )}
      </SiteTop>

      <main className={`${f.main} ${s.ground}`}>
        <Stage
          sign={sign}
          title={title}
          soft={challenge ? 'Beat it.' : 'with Bhai'}
          lede={
            challenge
              ? challenge.day === board.day
                ? 'The same balls they faced. Bat once, or till you beat it.'
                : `The balls of ${dayLabel(challenge.day)}, the ones they faced. Today’s table is played on today’s.`
              : 'Everybody bats the same balls today. Three wickets, every over asks for more, and the top score wears the Orange Cap.'
          }
          fine={signedIn ? 'Your best of the day goes on the table.' : 'Free to play. Sign in to put your name on the table.'}
        >
          {!challenge && prize ? (
            <p className={s.prize} data-testid="prize-today">
              <b>
                Today’s top {prize.places} share {prize.usdt} USDT.
              </b>{' '}
              <span>Free to play.</span> <a href="#prize-rules">How it’s paid</a>
            </p>
          ) : !challenge && ahead ? (
            <p className={s.prize} data-testid="prize-ahead">
              <b>
                {dayLabel(ahead.day)}
                {aheadMatch ? ` · India v ${KITS[aheadMatch.rival].name}` : ''}:
              </b>{' '}
              the top {ahead.places} share {ahead.usdt} USDT. <span>Free to play.</span>
            </p>
          ) : null}
          {challenge ? (
            <ScoreLine label="Target" name={`One more than ${them}`} runs={challenge.runs + 1} says={`Target ${challenge.runs + 1}: one more than ${them}’s ${challenge.runs}`} />
          ) : board.on ? (
            <ScoreLine
              cap
              label="Orange Cap"
              name={cap ? (cap.mine ? 'You' : cap.name) : 'Nobody yet today'}
              runs={cap ? cap.runs : null}
              says={cap ? `Orange Cap: ${cap.mine ? 'you' : cap.name}, ${cap.runs} runs` : 'Orange Cap: nobody has it yet today'}
            />
          ) : null}
          <button type="button" className={w.key} data-tone="black" onClick={play} onPointerEnter={warm} onFocus={warm} aria-busy={opening === 'opening' || undefined} data-play="supercricket">
            {opening === 'opening' ? <ArcLoader size="sm" tone="inherit" label="Opening the game" /> : null}
            {opening === 'failed' ? 'Didn’t load. Try again' : challenge ? 'Bat the same balls' : 'Play today’s balls'}
          </button>
        </Stage>

        <div className={s.left}>
          {prizes && prizes.awards.length > 0 ? (
            <section className={s.won} aria-label="Your SuperCricket prizes">
              {prizes.awards.map((a) => (
                <Award key={a.id} award={a} wallet={prizes.wallet} />
              ))}
            </section>
          ) : null}
          {board.on ? (
            <Scoreboard
              id="table-title"
              title="Today’s table"
              count={board.players > 0 ? `${board.players} ${board.players === 1 ? 'batter' : 'batters'}` : null}
              foot={
                <>
                  {board.rows.length > 0 ? <span>Tap a batter to bat their balls.</span> : null}
                  <span>New balls at midnight, India time.</span>
                </>
              }
            >
              {board.rows.length === 0 ? (
                <Unplayed>Nobody is on today’s table yet. The cap goes to the first name on it.</Unplayed>
              ) : (
                <Rows>
                  {board.rows.map((r) => (
                    <Row
                      key={r.code}
                      place={r.place}
                      name={r.name}
                      runs={r.runs}
                      me={r.me}
                      cash={prize && prizeAt(prize, r.place) !== null ? `${prizeAt(prize, r.place)} USDT` : null}
                      href={`/supercricket/c/${r.code}`}
                      says={`${r.place}. ${r.name}, ${r.runs} runs. Bat the same balls`}
                    />
                  ))}
                </Rows>
              )}
              {mine && mine.named && !listed ? (
                <p className={s.mine}>
                  You are #{mine.place} with {mine.best}.
                </p>
              ) : null}
              {signedIn && !batter && mine ? (
                <div className={s.nameCard}>
                  <p className={s.partTitle}>
                    Your best today is {mine.best}. Put your name on the table: it would stand #{mine.place}.
                  </p>
                  <NameForm
                    suggestion={suggestion}
                    onNamed={(r) => {
                      setBatter(r.name);
                      router.refresh();
                    }}
                  />
                </div>
              ) : null}
            </Scoreboard>
          ) : null}
        </div>
        {results.length > 0 ? (
          <div className={s.results}>
            {results.map((r) => (
              <Winners key={r.day} result={r} />
            ))}
          </div>
        ) : null}
        <HowLamps scams={scamsOn(challenge?.day ?? board.day)} />

        <Roll>
          {[
            match && board.sides ? <Fans key="fans" sides={board.sides} home="india" away={match.rival} /> : null,
            shown && !challenge ? <PrizeRules key="rules" prize={shown} /> : null,
            board.on && board.yesterday ? <Yesterday key="yesterday" label="Yesterday’s cap" name={board.yesterday.name} runs={board.yesterday.runs} /> : null,
          ]}
        </Roll>
      </main>

      {open ? (
        <GameBoundary onError={() => setOpen(false)}>
          <Suspense fallback={null}>
            <DayGame
              search={null}
              promise={
                challenge
                  ? `Same balls ${them} faced. ${challenge.runs + 1} to win.`
                  : board.on
                    ? 'Same balls for everybody today. Top score wears the Orange Cap.'
                    : 'Same balls for everybody today.'
              }
              intro={challenge ? `${them} made ${challenge.runs} · ${dayLabel(challenge.day)}` : `Today’s balls · ${dayLabel(board.day)}`}
              arrival={null}
              onMove={close}
              onClose={close}
              serverNow={serverNow}
              floor={board.day}
              challenge={challenge ? { code: challenge.code, day: challenge.day, name: challenge.name, runs: challenge.runs } : null}
              signIn={signIn}
              rate={rate}
              onTable={onTable}
              onNamed={setBatter}
            />
          </Suspense>
        </GameBoundary>
      ) : null}
    </div>
  );
}

/** An address by its two ends, held together: a line never breaks at the dots. */
const shortAddress = (address: string): string => `${address.slice(0, 5)}\u2060…\u2060${address.slice(-4)}`;

/**
 * A prize the person won (ADR 0050): what and where, and the one step left — ask for it to their account's TRC20 wallet,
 * add one first, or nothing: on its way, or not paid. Once it is sent: the way to sell it for rupees, and its transaction.
 */
function Award({ award, wallet }: { readonly award: MyAward; readonly wallet: { readonly address: string } | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = await claimPrizeAction({ awardId: award.id });
      if (out.ok) router.refresh();
      else setError(out.message);
    } catch {
      setError('That didn’t go through. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const elsewhere = wallet && award.address && wallet.address !== award.address;
  return (
    <article className={s.award} data-status={award.status} data-testid="prize-award">
      <CapIcon />
      <div>
        <p className={s.partTitle}>{award.status === 'VOID' ? `${award.usdt} USDT, not paid` : `You won ${award.usdt} USDT`}</p>
        <p>
          #{award.place} on {dayLabel(award.day)} · {award.runs} runs
        </p>
        <p>
          {award.status === 'PAID'
            ? `Sent to ${award.address ? shortAddress(award.address) : 'your wallet'}.`
            : award.status === 'VOID'
              ? 'Not paid after our check of the top. Ask Bhai if you think that’s wrong.'
              : award.status === 'CLAIMED'
                ? `Asked for: it goes to ${award.address ? shortAddress(award.address) : 'your wallet'} within three days.`
                : !award.open
                  ? `It was to be asked for by ${dayLabel(award.claimBy)}.`
                  : wallet
                    ? `Ask for it by ${dayLabel(award.claimBy)}. It goes to your USDT (TRC20) wallet ${shortAddress(wallet.address)}.`
                    : `Add your USDT (TRC20) wallet, then ask for it here by ${dayLabel(award.claimBy)}.`}
        </p>
        {error ? <p role="alert">{error}</p> : null}
      </div>
      {award.status === 'PAID' ? (
        // The prize is in the winner's own wallet: the next thing it can become is rupees, on the Exchange (ADR 0051).
        <div className={s.awardKeys}>
          <a className={w.key} data-tone="black" data-size="md" href={`/exchange?direction=sell&amount=${encodeURIComponent(award.usdt)}`} data-testid="prize-sell">
            Sell for rupees
          </a>
          {award.txHash ? (
            <a href={`https://tronscan.org/#/transaction/${award.txHash}`} target="_blank" rel="noreferrer">
              See it
            </a>
          ) : null}
        </div>
      ) : award.open && award.status === 'AWARDED' ? (
        <div className={s.awardKeys}>
          {wallet ? (
            <button type="button" className={w.key} data-tone="black" data-size="md" onClick={ask} disabled={busy} aria-busy={busy || undefined}>
              {busy ? 'Asking' : 'Ask for it'}
            </button>
          ) : (
            <a className={w.key} data-tone="black" data-size="md" href="/destinations">
              Add a wallet
            </a>
          )}
        </div>
      ) : award.open && award.status === 'CLAIMED' && elsewhere ? (
        <div className={s.awardKeys}>
          <button type="button" onClick={ask} disabled={busy}>
            Send to {shortAddress(wallet.address)} instead
          </button>
        </div>
      ) : null}
    </article>
  );
}
