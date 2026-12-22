import { telegramFromEnv } from '@inrp2p/adapters';
import { telegramLinkOf } from '@inrp2p/clients';
import { clientInbox } from '@inrp2p/notifications';
import { businessNow } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { MESSAGE_WORDS } from '../../../content/window/messages.ts';
import { currentLang } from '../../../i18n/server.ts';
import { memberPage } from '../../../server/client.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { MessageRoll } from './MessageRoll.tsx';
import { printed } from './printed.ts';

export const dynamic = 'force-dynamic';

/** How far back the roll goes; what is older stays with its deal. */
const PRINTED = 50;

/**
 * The client's inbox, printed as a roll. Every message here exists because a command wrote a state change and enqueued an
 * event in the same transaction, so nothing in it can be true of a trade that did not happen.
 */
export default async function NotificationsPage() {
  // Every member reads its client's inbox, Exchange or not: a trader's approval and its orders arrive here too.
  const ctx = await memberPage();
  const [rows, now, lang, link] = await Promise.all([
    clientInbox(ctx.db, ctx.member.clientId, { limit: PRINTED }),
    businessNow(ctx.db),
    currentLang(),
    telegramFromEnv() ? telegramLinkOf(ctx.db, ctx.actor.userId) : null,
  ]);

  return (
    <>
      <PageHead title={MESSAGE_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <MessageRoll messages={rows.map((r) => printed(r, lang))} full={rows.length === PRINTED} now={now.toISOString()} offerTelegram={link !== null && link.status !== 'ACTIVE'} words={MESSAGE_WORDS[lang]} />
      </WindowLang>
    </>
  );
}
