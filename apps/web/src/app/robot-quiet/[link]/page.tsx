import type { Metadata } from 'next';
import { dayOf } from '@inrp2p/robot/super-over';
import { Door } from '../../../components/door/Door.tsx';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { LINK_WORDS } from '../../../content/window/links.ts';
import { currentLang } from '../../../i18n/server.ts';
import { pageNow } from '../../../server/page-now.ts';
import { matchOn } from '../../(client)/_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { QuietForm } from './QuietForm.tsx';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Stop Bhai’s messages · INRP2P', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/**
 * The link at the foot of the robot's email (ADR 0034 §2.4). Opening it changes nothing — mail scanners open links — the
 * person presses the button. It stops the robot's messages outside the app to the one person the email was for; deal
 * alerts, codes and the inbox are untouched.
 */
export default async function RobotQuietPage({ params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  const lang = await currentLang();
  return (
    <Door lang={lang} home="/">
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(pageNow())) !== null}>
        <QuietForm link={decodeURIComponent(link)} words={LINK_WORDS[lang].quiet} />
      </WindowLang>
    </Door>
  );
}
