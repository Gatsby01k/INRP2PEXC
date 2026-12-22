import { redirect } from 'next/navigation';
import { businessNow } from '@inrp2p/quotes';
import { bhaiState } from '@inrp2p/robot';
import { dayOf } from '@inrp2p/robot/super-over';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { INVITE_WORDS } from '../../../content/window/invite.ts';
import { currentLang } from '../../../i18n/server.ts';
import { workspacePage } from '../../../server/client.ts';
import { publicOrigin } from '../../../server/site.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { InviteScreen } from './InviteScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * Bring a bhai (ADR 0039): this person's own invite link, ready to send on WhatsApp or Telegram; the people who opened an
 * account through it and what each one's deals earned; and what can be withdrawn to their wallet.
 */
export default async function InvitePage() {
  const ctx = await workspacePage();
  if (ctx.access.kind !== 'MEMBER') redirect('/open-account');
  const [state, origin, now, lang] = await Promise.all([bhaiState(ctx.db, ctx.actor.userId), publicOrigin(), businessNow(ctx.db), currentLang()]);
  if (!state) redirect('/open-account');
  const pct = state.shareBps % 100 === 0 ? `${state.shareBps / 100}%` : `${(state.shareBps / 100).toFixed(1)}%`;
  return (
    <>
      <PageHead title={INVITE_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <InviteScreen state={state} link={state.code ? `${origin}/b/${state.code}` : null} pct={pct} words={INVITE_WORDS[lang]} />
      </WindowLang>
    </>
  );
}
