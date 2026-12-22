import { businessNow } from '@inrp2p/quotes';
import { openConversation } from '@inrp2p/robot';
import { dayOf } from '@inrp2p/robot/super-over';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { TALK_WORDS } from '../../../content/window/talk.ts';
import { currentLang } from '../../../i18n/server.ts';
import { workspacePage } from '../../../server/client.ts';
import { robotSceneFor } from '../../../server/robot.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { TalkScreen } from './TalkScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * Bhai's own page (ADR 0034, ADR 0041): the conversation the masthead opens, with the whole window — where a note from
 * him or the desk's answer to a question links to. What he says first is read with the page.
 */
export default async function RobotPage() {
  const ctx = await workspacePage();
  const [lang, now, scene] = await Promise.all([currentLang(), businessNow(ctx.db), robotSceneFor(ctx.db, ctx.access, null)]);
  const first = await openConversation(ctx.db, { ...scene, channel: 'APP' });
  const words = TALK_WORDS[lang];
  return (
    <>
      <PageHead title={words.title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <TalkScreen first={first} words={words} />
      </WindowLang>
    </>
  );
}
