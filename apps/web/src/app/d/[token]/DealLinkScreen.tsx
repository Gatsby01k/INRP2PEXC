'use client';

import type { DeskPage } from '@inrp2p/traders';
import a from '../../../components/door/ask.module.css';
import { speaking } from '../../../components/door/speaking.ts';
import w from '../../../components/window/window.module.css';
import type { LinkWords } from '../../../content/window/links.ts';
import { useLang } from '../../../components/window/words.tsx';
import { useServerClock } from '../../(client)/exchange/useServerClock.ts';
import { DealBoard, type DealLink, DealSlip, OverSlip, overOf } from './DealBoard.tsx';

/** The deal on the link, and the one thing to do with it — counting down to its expiry from the server's clock. */
export function DealLinkScreen({ view, desk, now: serverNow, takeUrl, words, how }: { view: DealLink; desk: DeskPage | null; now: string; takeUrl: string; words: LinkWords['deal']; how: LinkWords['how'] }) {
  const lang = useLang();
  const now = useServerClock(serverNow, view.state === 'OPEN');
  const left = Date.parse(view.expiresAt) - now;
  const over = overOf(view, left);
  const prices = `/${view.desk.handle}`;
  return (
    <DealBoard link={view} desk={desk} over={over} left={left} words={words} how={how} prices={prices}>
      {over ? (
        <OverSlip link={view} over={over} words={words} prices={prices} />
      ) : (
        <DealSlip link={view} now={now} words={words} lang={lang}>
          <div className={a.go}>
            <a className={w.key} href={speaking(takeUrl, lang)}>
              {words.signIn}
            </a>
            <p className={a.under}>{words.first}</p>
          </div>
        </DealSlip>
      )}
    </DealBoard>
  );
}
