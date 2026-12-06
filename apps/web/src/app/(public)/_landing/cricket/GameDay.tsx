import { type ReactNode, Suspense } from 'react';
import Link from 'next/link';
import { telegramFromEnv } from '@inrp2p/adapters';
import { type Board, type SideRuns, playBoard, playCaps, playSides, prizeResults } from '@inrp2p/robot';
import { type Prize, prizeAhead, prizeAt, prizeOn, prizesSince } from '@inrp2p/robot/prize';
import { dayLabel, scamsOn } from '@inrp2p/robot/super-over';
import { CRICKET, MATCH_PAGES, type MatchPage, fill, matchPageNear, matchStatus, seriesOf } from '../../../../content/cricket.ts';
import { GAME_PAGE_PATH } from '../../../../content/site.ts';
import { marketReading } from '../../../../server/market.ts';
import { getRuntime } from '../../../../server/runtime.ts';
import { CapIcon } from '../../../(client)/_play/CapIcon.tsx';
import { Crest } from '../../../(client)/_play/Crest.tsx';
import { KITS, type RivalId, rivalKit } from '../../../(client)/_play/kits.ts';
import { matchOn } from '../../../(client)/_play/match.ts';
import { Fans, HowLamps, PrizeRules, Winners } from '../../../supercricket/parts.tsx';
import s from '../../../supercricket/supercricket.module.css';
import { rateOf } from '../guide/RateNow.tsx';
import type { CardSide } from '../match/GameCard.tsx';
import c from './cricket.module.css';
import { prizeOfMatch, whenOf } from './facts.ts';

/**
 * What a public game page shows under its ground (ADR 0051): the day's table, the two sides' runs, how a prize is paid
 * and what it is in rupees, how the game plays — and, for a match that is over, the table of its day in place of today's.
 * Read from the database as the page is drawn, behind a boundary: the ground and its words never wait for it, and a
 * database that answers late or not at all leaves the page without a table, never without the page.
 */

/** What the database answers in time, or null. */
async function soon<T>(work: () => Promise<T>, ms = 2_500): Promise<T | null> {
  try {
    return await Promise.race([work(), new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
  } catch {
    return null;
  }
}

/** India and the side it plays, as a match day's two buttons: the crests drawn here, on the server. */
export function gameSides(rival: RivalId): readonly CardSide[] {
  return [KITS.india, KITS[rival]].map((kit) => ({ id: kit.id, name: kit.name, crest: <Crest kit={kit} className={c.sideCrest} /> }));
}

/** The prize a page's ground speaks of: today's, one still to come, or one a day already shared. */
export function PrizeLine({ kind, prize, when }: { readonly kind: 'today' | 'ahead' | 'over'; readonly prize: Prize; readonly when?: string | undefined }) {
  const values = { places: prize.places, usdt: prize.usdt, when: when ?? dayLabel(prize.day) };
  return (
    <p className={`${s.prize} ${c.prizeOn}`} data-testid={`prize-${kind}`}>
      <b>{fill(CRICKET.prize[kind], values)}</b>
      {kind === 'over' ? null : <> {CRICKET.prize.free}</>}
      {kind === 'today' ? (
        <>
          {' '}
          <a href="#prize-rules">{CRICKET.prize.how}</a>
        </>
      ) : null}
    </p>
  );
}

/** A day's table as the public pages show it: the names are words, not ways to a friend's page. */
function DayTable({ board, title, prize, empty, foot }: { readonly board: Board; readonly title: string; readonly prize: Prize | null; readonly empty: string; readonly foot: ReactNode }) {
  return (
    <section className={s.board} aria-labelledby="table-title" data-testid="day-table">
      <header className={s.boardHead}>
        <h2 id="table-title" className={s.boardTitle}>
          {title}
        </h2>
        <span className={s.count}>
          {board.players} {board.players === 1 ? CRICKET.table.batters.one : CRICKET.table.batters.many}
        </span>
      </header>
      {board.rows.length === 0 ? (
        <p className={s.empty}>{empty}</p>
      ) : (
        <>
          <div className={s.columns} aria-hidden="true">
            <span>{CRICKET.table.columns.place}</span>
            <span>{CRICKET.table.columns.batter}</span>
            <span>{CRICKET.table.columns.runs}</span>
          </div>
          <ol className={s.rows}>
            {board.rows.map((r) => (
              <li key={r.code} className={s.row} data-top={r.place === 1 ? '' : undefined}>
                <span className={`${s.rowLink} ${c.plain}`}>
                  <span className={s.place}>{r.place === 1 ? <CapIcon className={s.rowCap} /> : r.place}</span>
                  <span className={s.name}>
                    <span className={s.nameText}>{r.name}</span>
                    {prize && prizeAt(prize, r.place) !== null ? <span className={s.cash}>{prizeAt(prize, r.place)} USDT</span> : null}
                  </span>
                  <span className={s.runs}>{r.runs}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <footer className={s.foot}>{foot}</footer>
    </section>
  );
}

/** About what `usdt` USDT are in rupees at `rateMicro` micro-rupees each: whole rupees, as an "about" figure is said. */
const aboutRupees = (usdt: number, rateMicro: bigint): string => `₹${Number((BigInt(usdt) * rateMicro + 500_000n) / 1_000_000n).toLocaleString('en-IN')}`;

/** What a prize is in rupees at the market's rate as the page was opened, and the way to how USDT becomes them. */
async function PrizeRupees({ prize }: { readonly prize: Prize }) {
  const reading = await soon(() => marketReading());
  const rate = rateOf('SELL_USDT', reading);
  return (
    <p className={c.rupees} data-testid="prize-rupees">
      {rate ? <span>{fill(CRICKET.prize.rupees, { usdt: prize.usdt, rupees: aboutRupees(prize.usdt, rate.micro) })}</span> : null}
      <Link href="/usdt-to-inr" prefetch={false}>
        {CRICKET.prize.sell}
      </Link>
    </p>
  );
}

/** The bot's name, or null: a deployment without the bot, or one whose settings the adapter refuses, has no way in to offer. */
function botName(): string | null {
  try {
    return telegramFromEnv()?.botUsername ?? null;
  } catch {
    return null;
  }
}

/** The way to the game in Telegram, where a chat or a group keeps its own table. Absent on a deployment without the bot. */
function InTelegram() {
  const bot = botName();
  if (!bot) return null;
  return (
    <p className={c.rupees} data-testid="play-telegram">
      <b>{CRICKET.telegram.title}</b>
      <span>{CRICKET.telegram.sub}</span>
      <a href={`https://t.me/${bot}?start=play`} rel="noopener">
        {CRICKET.telegram.go}
      </a>
    </p>
  );
}

/** The runs of some days' sides, added up: a match played over several days. */
function addSides(days: readonly (readonly SideRuns[])[]): SideRuns[] {
  const sum = new Map<string, { runs: number; innings: number }>();
  for (const side of days.flat()) {
    const have = sum.get(side.side) ?? { runs: 0, innings: 0 };
    sum.set(side.side, { runs: have.runs + side.runs, innings: have.innings + side.innings });
  }
  return [...sum].map(([side, v]) => ({ side, ...v }));
}

/** A match that is over: the table of its day (or each day's Orange Cap), who won its prize, and how the sides' fans batted. */
async function MatchOver({ page, today }: { readonly page: MatchPage; readonly today: string }) {
  const db = getRuntime().appDb;
  const rival = rivalKit(page.rival);
  const last = page.days.at(-1)!;
  const single = page.days.length === 1;
  const prize = prizeOfMatch(page);
  const [board, result, sides, caps] = await Promise.all([
    single ? soon(() => playBoard(db, { day: last, userId: null, limit: 10 })) : null,
    prize ? soon(() => prizeResults(db, prize.day)) : null,
    rival ? soon(() => Promise.all(page.days.map((day) => playSides(db, day)))) : null,
    single ? null : soon(() => playCaps(db, page.days)),
  ]);
  const fans = sides ? addSides(sides) : [];
  const winners = result && result.closed && result.rows.length > 0 ? result : null;
  return (
    <div className={s.below}>
      {winners ? (
        <Winners result={winners} />
      ) : board?.on ? (
        <DayTable board={board} title={fill(CRICKET.table.day, { when: dayLabel(last) })} prize={null} empty={CRICKET.table.emptyDay} foot={null} />
      ) : caps ? (
        <section className={c.caps} aria-labelledby="caps-title">
          <h2 id="caps-title" className={c.capsTitle}>
            {CRICKET.caps.title}
          </h2>
          <ol className={c.capRows}>
            {page.days.map((day) => {
              const cap = caps.find((x) => x.day === day);
              return (
                <li key={day} className={c.capRow}>
                  <span className={c.capDay}>{dayLabel(day)}</span>
                  <span>{cap ? cap.name : CRICKET.caps.none}</span>
                  {cap ? <span className={c.capRuns}>{cap.runs}</span> : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
      <aside className={s.side} aria-label="How it plays">
        {rival && fans.some((x) => x.runs > 0) ? <Fans sides={fans} home="india" away={rival} title={single ? CRICKET.fans.day : CRICKET.fans.match} sub={CRICKET.fans.sub} /> : null}
        <HowLamps scams={scamsOn(today)} />
      </aside>
    </div>
  );
}

/**
 * Under the ground. `page` is the match whose page this is, or null on the game's own page. A match still to come, or
 * being played, shows today's table — the game is on every day; one that is over shows its own day.
 */
export async function GameDay({ today, page, signIn }: { readonly today: string; readonly page: MatchPage | null; readonly signIn: string }) {
  if (page && matchStatus(page, today) === 'OVER') return <MatchOver page={page} today={today} />;
  const db = getRuntime().appDb;
  const match = matchOn(today);
  const prize = prizeOn(today);
  // The prize the page speaks of: today's, the match's own, or — on the game's page — the next one within a week.
  const told = prize ?? (page ? prizeOfMatch(page) : prizeAhead(today));
  const [board, results] = await Promise.all([
    // The page's own day, not the database's: what the ground says is today is the table that is read.
    soon(() => playBoard(db, { day: today, userId: null, limit: prize ? prize.places : 10, sides: match !== null })),
    // Prize days of the last fortnight that the desk closed: who won, and what was sent. On the game's page.
    page ? null : soon(() => Promise.all(prizesSince(today, 14).filter((p) => p.day < today).map((p) => prizeResults(db, p.day)))),
  ]);
  return (
    <div className={s.below}>
      {board?.on ? (
        <DayTable
          board={board}
          title={CRICKET.table.today}
          prize={prize}
          empty={CRICKET.table.empty}
          foot={
            <>
              <a className={c.signName} href={signIn}>
                {CRICKET.table.name}
              </a>
              <span>{CRICKET.table.foot}</span>
            </>
          }
        />
      ) : null}
      <aside className={s.side} aria-label="How it plays">
        {match && board?.sides ? <Fans sides={board.sides} home="india" away={match.rival} /> : null}
        {told ? <PrizeRules prize={told} /> : null}
        {told ? (
          <Suspense fallback={null}>
            <PrizeRupees prize={told} />
          </Suspense>
        ) : null}
        <HowLamps scams={scamsOn(today)} />
        <InTelegram />
        {board?.on && board.yesterday ? (
          <p className={s.yesterday}>
            <CapIcon className={s.yesterdayCap} />
            <span>
              {CRICKET.caps.yesterday}: <strong>{board.yesterday.name}</strong> · {board.yesterday.runs}
            </span>
          </p>
        ) : null}
      </aside>
      {(results ?? []).filter((r) => r.closed && r.rows.length > 0).map((r) => (
        <Winners key={r.day} result={r} />
      ))}
    </div>
  );
}

/** The match being played today, or the next one to come, and the way to its page. On the game's page. */
export function NextMatch({ today }: { readonly today: string }) {
  const page = matchPageNear(today);
  if (!page) return null;
  const prize = prizeOfMatch(page);
  const playing = matchStatus(page, today) === 'TODAY';
  return (
    <Link href={page.path} className={c.next} prefetch={false} data-testid="next-match">
      <span className={c.label}>
        {playing ? CRICKET.next.playing : CRICKET.next.label} · {whenOf(page)}
      </span>
      <span className={c.nextTitle}>India v {page.rival}</span>
      <span className={c.nextSub}>
        {page.match} · {page.city}
        {prize ? ` · ${fill(CRICKET.guide.share.en, { places: prize.places, usdt: prize.usdt })}` : ''}
      </span>
      <span className={c.nextGo}>{CRICKET.next.go}</span>
    </Link>
  );
}

/**
 * The season's matches, each a way to its page: every one of them on the game's page, a match's own series on its page.
 * The matches are the fixtures' (`content/cricket.ts`), so a page cannot be linked that does not exist.
 */
export function Season({ today, of }: { readonly today: string; readonly of?: MatchPage | undefined }) {
  const pages = of ? seriesOf(of) : MATCH_PAGES;
  if (pages.length === 0) return null;
  return (
    <nav className={c.season} aria-labelledby="season-title" id="season">
      <h2 id="season-title" className={c.seasonTitle}>
        {of ? CRICKET.series.title : CRICKET.series.all}
      </h2>
      <ul className={c.fixtures}>
        {pages.map((p) => {
          const status = matchStatus(p, today);
          const prize = prizeOfMatch(p);
          return (
            <li key={p.slug}>
              <Link href={p.path} className={c.fixture} prefetch={false} aria-current={p === of ? 'page' : undefined} data-over={status === 'OVER' ? '' : undefined}>
                <span className={c.fixtureWhen}>
                  {status === 'TODAY' ? CRICKET.next.today : whenOf(p)}
                  {status === 'OVER' ? ` · ${CRICKET.next.played}` : null}
                  {prize && status !== 'OVER' ? <span className={c.badge}>{prize.usdt} USDT</span> : null}
                </span>
                <span className={c.fixtureName}>India v {p.rival}</span>
                <span className={c.fixtureSub}>
                  {p.match} · {p.city}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {of ? (
        <Link href={`${GAME_PAGE_PATH}#season`} className={c.more} prefetch={false}>
          {CRICKET.series.all}
        </Link>
      ) : null}
    </nav>
  );
}
