'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Board, Challenge, MyAward, MyPrizes, PrizeResult } from '@inrp2p/robot';
import { prizeAhead, prizeAt, prizeOn } from '@inrp2p/robot/prize';
import { dayLabel, scamsOn } from '@inrp2p/robot/super-over';
import mark from '../../../../../brand/inrp2p-mark.png';
import robot from '../(public)/_landing/robot/stills/robot-cricket.webp';
import { LedSign } from '../(public)/_landing/led/LedSign.tsx';
import { ArcLoader } from '@inrp2p/ui';
import { DayGame, GameBoundary, loadGame } from '../(client)/_play/PlayStrip.tsx';
import { CapIcon, NameForm, claimKeptInnings } from '../(client)/_play/table.tsx';
import { takeCarried } from '../(client)/_play/kept.ts';
import { KITS } from '../(client)/_play/kits.ts';
import { matchOn } from '../(client)/_play/match.ts';
import { claimPrizeAction } from '../../server/actions/play.ts';
import shell from '../(client)/shell.module.css';
import frame from '../public-desk/storefront.module.css';
import { Fans, Ground, HowLamps, PrizeRules, Stumps, Winners } from './parts.tsx';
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
 * SuperCricket's own page (ADR 0048): a cricket ground in the mark's orange — Bhai at the crease in his match-day kit,
 * the stumps behind him, the boundary rope along the foot — with the day's balls, who wears the Orange Cap on the
 * scoreboard, and the one button that plays; today's table under it. Anybody plays; a signed-in person's best stands on
 * the table under their name, and the top of it wears the cap until somebody makes more. A friend's link opens the
 * same page on the balls of the innings it asks them to beat, with its target on the scoreboard.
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

  return (
    <div className={frame.page}>
      <div className={frame.backdrop} aria-hidden="true" />
      <header className={frame.bar}>
        <a className={frame.by} href={home}>
          <img src={mark.src} width={22} height={22} alt="" className={frame.byMark} />
          <span>
            <strong>INRP2P Exchange</strong>
          </span>
        </a>
        {signedIn ? (
          <span className={s.who}>{batter ?? 'Signed in'}</span>
        ) : (
          <a className={s.signIn} href={signIn}>
            Sign in
          </a>
        )}
      </header>

      <main className={s.main}>
        <section className={`${shell.brandField} ${s.stage}`} aria-labelledby="game-title">
          <Ground />
          <div className={s.crease} aria-hidden="true">
            <Stumps className={s.stumps} />
            <img className={s.bhai} src={robot.src} width={robot.width} height={robot.height} alt="Bhai at the crease in his helmet, bat raised" decoding="async" fetchPriority="high" />
          </div>

          <div className={s.copy}>
            <span className={s.chip}>
              <i className={s.dot} aria-hidden="true" />
              {challenge ? `${them}’s innings · ${dayLabel(challenge.day)}` : match ? `India v ${KITS[match.rival].name} · ${dayLabel(board.day)}` : `Today’s balls · ${dayLabel(board.day)}`}
            </span>
            {challenge ? (
              <h1 id="game-title" className={s.title}>
                {them} made {challenge.runs}.<span className={s.soft}> Beat it.</span>
              </h1>
            ) : (
              <h1 id="game-title" className={s.title}>
                SuperCricket<span className={s.soft}> with Bhai</span>
              </h1>
            )}
            <p className={s.lede}>
              {challenge
                ? challenge.day === board.day
                  ? 'The same balls they faced. Bat once, or till you beat it.'
                  : `The balls of ${dayLabel(challenge.day)}, the ones they faced. Today’s table is played on today’s.`
                : 'Everybody bats the same balls today. Three wickets, every over asks for more, and the top score wears the Orange Cap.'}
            </p>
            {!challenge && prize ? (
              <p className={s.prize} data-testid="prize-today">
                <b>
                  Today’s top {prize.places} share {prize.usdt} USDT.
                </b>{' '}
                Free to play. <a href="#prize-rules">How it’s paid</a>
              </p>
            ) : !challenge && ahead ? (
              <p className={s.prize} data-testid="prize-ahead">
                <b>
                  {dayLabel(ahead.day)}
                  {aheadMatch ? ` · India v ${KITS[aheadMatch.rival].name}` : ''}:
                </b>{' '}
                the top {ahead.places} share {ahead.usdt} USDT. Free to play.
              </p>
            ) : null}

            {challenge ? (
              <div className={s.score} role="group" aria-label={`Target ${challenge.runs + 1}: one more than ${them}’s ${challenge.runs}`}>
                <span className={s.scoreWords}>
                  <span className={s.scoreLabel}>Target</span>
                  <span className={s.scoreName}>One more than {them}</span>
                </span>
                <LedSign id="led-target" text={String(challenge.runs + 1)} className={s.scoreLed} />
              </div>
            ) : board.on ? (
              <div className={s.score} role="group" aria-label={cap ? `Orange Cap: ${cap.mine ? 'you' : cap.name}, ${cap.runs} runs` : 'Orange Cap: nobody has it yet today'}>
                <span className={s.scoreCap}>
                  <CapIcon />
                </span>
                <span className={s.scoreWords}>
                  <span className={s.scoreLabel}>Orange Cap</span>
                  <span className={s.scoreName}>{cap ? (cap.mine ? 'You' : cap.name) : 'Nobody yet today'}</span>
                </span>
                {cap ? <LedSign id="led-cap" text={String(cap.runs)} className={s.scoreLed} /> : null}
              </div>
            ) : null}

            <button type="button" className={s.cta} onClick={play} onPointerEnter={warm} onFocus={warm} aria-busy={opening === 'opening' || undefined} data-play="supercricket">
              {opening === 'failed' ? 'Didn’t load. Try again' : challenge ? 'Bat the same balls' : 'Play today’s balls'}
              {opening === 'opening' ? (
                <ArcLoader size="sm" tone="inherit" label="Opening the game" />
              ) : (
                <svg viewBox="0 0 20 20" aria-hidden="true" className={s.arrow}>
                  <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
            <p className={s.fine}>{signedIn ? 'Your best of the day goes on the table.' : 'Free to play. Sign in to put your name on the table.'}</p>
          </div>
        </section>

        {prizes && prizes.awards.length > 0 ? (
          <section className={s.won} aria-label="Your SuperCricket prizes">
            {prizes.awards.map((a) => (
              <Award key={a.id} award={a} wallet={prizes.wallet} />
            ))}
          </section>
        ) : null}

        <div className={s.below}>
          {board.on ? (
            <section className={s.board} aria-labelledby="table-title">
              <header className={s.boardHead}>
                <h2 id="table-title" className={s.boardTitle}>
                  Today’s table
                </h2>
                <span className={s.count}>
                  {board.players} {board.players === 1 ? 'batter' : 'batters'}
                </span>
              </header>
              {board.rows.length === 0 ? (
                <p className={s.empty}>Nobody is on today’s table yet. The cap goes to the first name on it.</p>
              ) : (
                <>
                  <div className={s.columns} aria-hidden="true">
                    <span>#</span>
                    <span>Batter</span>
                    <span>Runs</span>
                  </div>
                  <ol className={s.rows}>
                    {board.rows.map((r) => (
                      <li key={r.code} className={s.row} data-me={r.me ? '' : undefined} data-top={r.place === 1 ? '' : undefined}>
                        <a className={s.rowLink} href={`/supercricket/c/${r.code}`} aria-label={`${r.place}. ${r.name}, ${r.runs} runs. Bat the same balls`}>
                          <span className={s.place}>{r.place === 1 ? <CapIcon className={s.rowCap} /> : r.place}</span>
                          <span className={s.name}>
                            <span className={s.nameText}>{r.name}</span>
                            {r.me ? <span className={s.you}>You</span> : null}
                            {prize && prizeAt(prize, r.place) !== null ? <span className={s.cash}>{prizeAt(prize, r.place)} USDT</span> : null}
                          </span>
                          <span className={s.runs}>{r.runs}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {mine && mine.named && !listed ? (
                <p className={s.mine}>
                  You are #{mine.place} with {mine.best}.
                </p>
              ) : null}
              {signedIn && !batter && mine ? (
                <div className={s.nameCard}>
                  <p className={s.nameTitle}>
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
              <footer className={s.foot}>
                {board.rows.length > 0 ? <span>Tap a batter to bat their balls.</span> : null}
                <span>New balls at midnight, India time.</span>
              </footer>
            </section>
          ) : null}

          {results.map((r) => (
            <Winners key={r.day} result={r} />
          ))}

          <aside className={s.side} aria-label="How it plays">
            {match && board.sides ? <Fans sides={board.sides} home="india" away={match.rival} /> : null}
            {shown && !challenge ? <PrizeRules prize={shown} /> : null}
            <HowLamps scams={scamsOn(challenge?.day ?? board.day)} />
            {board.on && board.yesterday ? (
              <p className={s.yesterday}>
                <CapIcon className={s.yesterdayCap} />
                <span>
                  Yesterday’s cap: <strong>{board.yesterday.name}</strong> · {board.yesterday.runs}
                </span>
              </p>
            ) : null}
          </aside>
        </div>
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

const shortAddress = (address: string): string => `${address.slice(0, 5)}…${address.slice(-4)}`;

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
      <CapIcon className={s.awardCap} />
      <div className={s.awardWords}>
        <p className={s.awardTitle}>
          {award.status === 'VOID' ? `${award.usdt} USDT, not paid` : `You won ${award.usdt} USDT`}
        </p>
        <p className={s.awardSub}>
          #{award.place} on {dayLabel(award.day)} · {award.runs} runs
        </p>
        <p className={s.awardSub}>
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
        {error ? (
          <p className={s.awardError} role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {award.status === 'PAID' ? (
        // The prize is in the winner's own wallet: the next thing it can become is rupees, on the Exchange (ADR 0051).
        <div className={s.awardActions}>
          <a className={s.awardAction} href={`/exchange?direction=sell&amount=${encodeURIComponent(award.usdt)}`} data-testid="prize-sell">
            Sell for rupees
          </a>
          {award.txHash ? (
            <a className={s.awardQuiet} href={`https://tronscan.org/#/transaction/${award.txHash}`} target="_blank" rel="noreferrer">
              See it
            </a>
          ) : null}
        </div>
      ) : award.open && award.status === 'AWARDED' ? (
        wallet ? (
          <button type="button" className={s.awardAction} onClick={ask} disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Asking' : 'Ask for it'}
          </button>
        ) : (
          <a className={s.awardAction} href="/destinations">
            Add a wallet
          </a>
        )
      ) : award.open && award.status === 'CLAIMED' && elsewhere ? (
        <button type="button" className={s.awardQuiet} onClick={ask} disabled={busy}>
          Send to {shortAddress(wallet.address)} instead
        </button>
      ) : null}
    </article>
  );
}
