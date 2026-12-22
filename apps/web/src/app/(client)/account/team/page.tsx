import { clientTeam } from '@inrp2p/clients';
import { businessNow } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { FRAME_WORDS } from '../../../../content/window/frame.ts';
import { TEAM_WORDS } from '../../../../content/window/team.ts';
import { currentLang } from '../../../../i18n/server.ts';
import { memberPage } from '../../../../server/client.ts';
import { matchOn } from '../../_play/match.ts';
import { WindowLang } from '../../../../components/window/words.tsx';
import { PageHead } from '../../_workspace/PageHead.tsx';
import { TeamWindow } from './TeamScreen.tsx';

export const dynamic = 'force-dynamic';

/** The account's team: who can act for it, and the invitations waiting (ADR 0020 §2.11). */
export default async function TeamPage() {
  const ctx = await memberPage();
  const [team, now, lang] = await Promise.all([clientTeam(ctx.db, ctx.member.clientId, ctx.actor.userId), businessNow(ctx.db), currentLang()]);
  return (
    <>
      <PageHead title={TEAM_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <TeamWindow members={team.members} invites={team.invites} isAdmin={ctx.member.role === 'CLIENT_ADMIN'} clientName={ctx.member.clientName} />
      </WindowLang>
    </>
  );
}
