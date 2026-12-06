'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Board, Challenge } from '@inrp2p/robot';
import { dayLabel, scamsOn } from '@inrp2p/robot/super-over';
import mark from '../../../../../brand/inrp2p-mark.png';
import robot from '../(public)/_landing/robot/stills/robot-cricket.webp';
import { LedSign } from '../(public)/_landing/led/LedSign.tsx';
import { ArcLoader } from '@inrp2p/ui';
import { DayGame, GameBoundary, loadGame } from '../(client)/_play/PlayStrip.tsx';
import { CapIcon, NameForm, claimKeptInnings } from '../(client)/_play/table.tsx';
import shell from '../(client)/shell.module.css';
import frame from '../public-desk/storefront.module.css';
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
  /** Where signing in starts, coming back here. */
  readonly signIn: string;
  /** Where the mark goes: the Exchange for somebody signed in, the site for anybody else. */
  readonly home: string;
}

/**
 * How the game plays, in lamps: what a tap is worth, what an over asks, what a run of boundaries does — and, on a day
 * whose balls have scams (ADR 0049), what a red ball asks (`SCAM_LAMP`).
 */
const HOW = [
  { led: '6', title: 'Tap as the ball meets the bat', sub: 'Dead on time, a six is worth 9.' },
  { led: '3', title: 'Three wickets', sub: 'Every over asks for more runs.' },
  { led: '×5', title: 'Boundaries in a row', sub: 'Every run counts up to five times.' },
] as const;
const SCAM_LAMP = { led: '4', title: 'Leave the red ball', sub: 'A scam left alone is a four. Touch it and you’re out.' } as const;

/**
 * SuperCricket's own page (ADR 0048): a cricket ground in the mark's orange — Bhai at the crease in his match-day kit,
 * the stumps behind him, the boundary rope along the foot — with the day's balls, who wears the Orange Cap on the
 * scoreboard, and the one button that plays; today's table under it. Anybody plays; a signed-in person's best stands on
 * the table under their name, and the top of it wears the cap until somebody makes more. A friend's link opens the
 * same page on the balls of the innings it asks them to beat, with its target on the scoreboard.
 */
export function SuperCricketPage({ board, serverNow, signedIn, name, suggestion, rate, challenge, signIn, home }: SuperCricketPageProps) {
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
  useEffect(() => {
    if (!signedIn) return;
    let gone = false;
    void claimKeptInnings().then((n) => {
      if (n > 0 && !gone) router.refresh();
    });
    return () => {
      gone = true;
    };
  }, [signedIn, router]);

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
              {challenge ? `${them}’s innings · ${dayLabel(challenge.day)}` : `Today’s balls · ${dayLabel(board.day)}`}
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

          <aside className={s.side} aria-label="How it plays">
            <ul className={s.how}>
              {(scamsOn(challenge?.day ?? board.day) ? [...HOW, SCAM_LAMP] : HOW).map((h) => (
                <li key={h.led} className={s.howItem}>
                  <span className={s.howLamp}>
                    <LedSign id={`led-how-${h.led === '×5' ? 'x5' : h.led}`} text={h.led} className={s.howLed} />
                  </span>
                  <span className={s.howWords}>
                    <span className={s.howTitle}>{h.title}</span>
                    <span className={s.howSub}>{h.sub}</span>
                  </span>
                </li>
              ))}
            </ul>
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

/** The ground the stage stands for: the outfield's shade and the boundary rope along the foot. Drawn once; nothing moves. */
function Ground() {
  return (
    <svg className={s.ground} viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M-40 260V128C150 58 360 34 560 40c180 6 330 40 480 96v124Z" className={s.field} />
      <path d="M-40 128C150 58 360 34 560 40c180 6 330 40 480 96" className={s.rope} />
    </svg>
  );
}

/** Three stumps and their bails, in the game's colours, behind Bhai at the crease. */
function Stumps({ className }: { readonly className?: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 60 150" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="stump" x1="0" x2="1">
          <stop offset="0" stopColor="#5d86ff" />
          <stop offset="0.45" stopColor="#3461e8" />
          <stop offset="1" stopColor="#1d3fae" />
        </linearGradient>
      </defs>
      <rect x="4" y="12" width="10" height="138" rx="4" fill="url(#stump)" />
      <rect x="25" y="12" width="10" height="138" rx="4" fill="url(#stump)" />
      <rect x="46" y="12" width="10" height="138" rx="4" fill="url(#stump)" />
      <rect x="2" y="5" width="27" height="7" rx="3.5" fill="#ff6a3d" />
      <rect x="31" y="5" width="27" height="7" rx="3.5" fill="#ff6a3d" />
    </svg>
  );
}
