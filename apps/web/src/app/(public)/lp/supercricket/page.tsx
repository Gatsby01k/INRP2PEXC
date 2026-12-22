import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { prizeAhead, prizeOn } from '@inrp2p/robot/prize';
import { dayLabel, dayOf } from '@inrp2p/robot/super-over';
import { CRICKET } from '../../../../content/cricket.ts';
import { GAME_PAGE_PATH, pageForPath } from '../../../../content/site.ts';
import { pageNow } from '../../../../server/page-now.ts';
import { appOrigin } from '../../../../server/site.ts';
import { KITS } from '../../../(client)/_play/kits.ts';
import { matchOn } from '../../../(client)/_play/match.ts';
import { GameDay, NextMatch, PrizeLine, Season, gameSides } from '../../_landing/cricket/GameDay.tsx';
import { PlayDoor } from '../../_landing/cricket/PlayDoor.tsx';
import c from '../../_landing/cricket/cricket.module.css';
import { pageMetadata } from '../../metadata.ts';
import { SitePageView } from '../../SitePageView.tsx';
import { Stage } from '../../../supercricket/parts.tsx';
import s from '../../../supercricket/supercricket.module.css';
import { onPublicHost } from './host.ts';

export const dynamic = 'force-dynamic';

/**
 * SuperCricket's public page (ADR 0051), the one a search engine reads.
 *
 * It lives at `/lp/supercricket` in the route tree and is served at `inrp2p.com/supercricket` by a rewrite in the proxy,
 * because that path in this build is the app host's game and two routes cannot own one path. The app host's page is the
 * game for somebody with an account and is never indexed; this one is the site's: Bhai's window and the game for anybody,
 * today's table, the next match and the season's matches, and under them the page's sections and questions.
 */
export async function generateMetadata(): Promise<Metadata> {
  const page = pageForPath(GAME_PAGE_PATH);
  return page ? pageMetadata(page) : {};
}

export default async function Page() {
  await onPublicHost();
  const page = pageForPath(GAME_PAGE_PATH);
  if (!page) notFound();
  const now = pageNow();
  const today = dayOf(now);
  const match = matchOn(today);
  const prize = prizeOn(today);
  const ahead = prize ? null : prizeAhead(today);
  const aheadMatch = ahead ? matchOn(ahead.day) : null;
  // Signing in is on the app's host, at the game's page there; the innings played here travel with it (`_play/kept.ts`).
  const signIn = `${appOrigin()}${GAME_PAGE_PATH}`;
  return (
    <SitePageView
      page={page}
      hero={
        <>
          <div className={s.ground}>
            <Stage
              sign={match ? `India v ${KITS[match.rival].name} · ${dayLabel(today)}` : `${CRICKET.chip.today} · ${dayLabel(today)}`}
              title={page.h1}
              soft={CRICKET.soft}
              lede={page.lede}
              fine={CRICKET.fine}
            >
              {prize ? (
                <PrizeLine kind="today" prize={prize} />
              ) : ahead ? (
                <PrizeLine kind="ahead" prize={ahead} when={`${dayLabel(ahead.day)}${aheadMatch ? ` · India v ${KITS[aheadMatch.rival].name}` : ''}`} />
              ) : null}
              <PlayDoor sides={match ? gameSides(match.rival) : null} label={CRICKET.play} serverNow={now} signIn={signIn} />
            </Stage>
            <Suspense fallback={<div className={`${s.left} ${c.pending}`} aria-hidden="true" />}>
              <GameDay today={today} page={null} signIn={signIn} />
            </Suspense>
          </div>
          <NextMatch today={today} />
          <Season today={today} />
        </>
      }
    />
  );
}
