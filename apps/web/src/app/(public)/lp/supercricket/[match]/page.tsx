import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { prizeOn } from '@inrp2p/robot/prize';
import { dayOf } from '@inrp2p/robot/super-over';
import { CRICKET, fill, matchIndexable, matchPageForSlug, matchSitePage } from '../../../../../content/cricket.ts';
import { GAME_PAGE_PATH } from '../../../../../content/site.ts';
import { pageNow } from '../../../../../server/page-now.ts';
import { appOrigin } from '../../../../../server/site.ts';
import { rivalKit } from '../../../../(client)/_play/kits.ts';
import { GameDay, PrizeLine, Season, gameSides } from '../../../_landing/cricket/GameDay.tsx';
import { PlayDoor } from '../../../_landing/cricket/PlayDoor.tsx';
import c from '../../../_landing/cricket/cricket.module.css';
import { factsOf, prizeOfMatch, whenOf } from '../../../_landing/cricket/facts.ts';
import { pageMetadata } from '../../../metadata.ts';
import { SitePageView } from '../../../SitePageView.tsx';
import { Stage } from '../../../../supercricket/parts.tsx';
import s from '../../../../supercricket/supercricket.module.css';
import { onPublicHost } from '../host.ts';

export const dynamic = 'force-dynamic';

/**
 * A match's public page (ADR 0051): `inrp2p.com/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026`, one for every match
 * the season's fixtures list, rendered from here by the proxy's rewrite. Before the match it says when it is and what the
 * day's best share; on the day it offers the two sides; after it, how each side's fans batted and who wore the cap. The
 * game is today's on every one of them — and none of them is the live score, which each says in its own words.
 */
type Params = Promise<{ match: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = matchPageForSlug((await params).match);
  if (!page) return {};
  const today = dayOf(pageNow());
  // A match more than a week away asks not to be indexed yet (`MATCH_INDEX_LEAD_DAYS`); its links are still followed.
  return { ...(await pageMetadata(matchSitePage(page, factsOf(page, today)))), robots: { index: matchIndexable(page, today), follow: true } };
}

export default async function Page({ params }: { params: Params }) {
  await onPublicHost();
  const match = matchPageForSlug((await params).match);
  if (!match) notFound();
  const now = pageNow();
  const today = dayOf(now);
  const facts = factsOf(match, today);
  const page = matchSitePage(match, facts);
  const prize = prizeOfMatch(match);
  const rival = rivalKit(match.rival);
  const signIn = `${appOrigin()}${GAME_PAGE_PATH}`;
  const chip = facts.status === 'TODAY' ? CRICKET.chip.match : facts.status === 'AHEAD' ? CRICKET.chip.ahead : CRICKET.chip.over;
  return (
    <SitePageView
      page={page}
      hero={
        <>
          <div className={s.ground}>
            <Stage sign={`${chip} · ${whenOf(match)}`} title={page.h1} soft={fill(CRICKET.match.h1Soft, { match: match.match, city: match.city })} lede={page.lede} fine={`${CRICKET.fine} ${CRICKET.notLive}`}>
              {!prize ? null : facts.status === 'OVER' ? (
                <PrizeLine kind="over" prize={prize} />
              ) : prizeOn(today) ? (
                <PrizeLine kind="today" prize={prize} />
              ) : (
                <PrizeLine kind="ahead" prize={prize} />
              )}
              <PlayDoor sides={facts.status === 'TODAY' && rival ? gameSides(rival) : null} label={CRICKET.play} serverNow={now} signIn={signIn} />
            </Stage>
            <Suspense fallback={<div className={`${s.left} ${c.pending}`} aria-hidden="true" />}>
              <GameDay today={today} page={match} signIn={signIn} />
            </Suspense>
          </div>
          <Season today={today} of={match} />
        </>
      }
    />
  );
}
