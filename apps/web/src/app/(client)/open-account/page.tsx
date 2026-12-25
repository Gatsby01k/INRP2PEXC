import { redirect } from 'next/navigation';
import { invitesForUser } from '@inrp2p/clients';
import { dayOf } from '@inrp2p/robot/super-over';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { OPEN_WORDS } from '../../../content/window/open-account.ts';
import { currentLang } from '../../../i18n/server.ts';
import { askedSlip } from '../../../server/asked.ts';
import { workspacePage } from '../../../server/client.ts';
import { pageNow } from '../../../server/page-now.ts';
import { safeReturnPath } from '../../../server/surface.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { OpenAccount } from './OpenAccount.tsx';

export const dynamic = 'force-dynamic';

/**
 * Opening an account (D-17): a person who signed in with the workspace code and has no account yet names it and
 * opens it — no operator admits them. Anyone who already has an account goes where it lives.
 */
export default async function OpenAccountPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const ctx = await workspacePage();
  // Someone who came from a desk's page or a deal link goes back there once the account exists; the deal somebody wrote
  // on the site is printed here too, and waits for them on the Exchange's slip (D-52).
  const next = safeReturnPath((await searchParams).next);
  if (ctx.access.kind === 'MEMBER') redirect(next ?? (ctx.access.member.exchangeAccess ? '/exchange' : '/traders'));
  const lang = await currentLang();
  const [invites, asked] = await Promise.all([invitesForUser(ctx.db, ctx.actor.userId), askedSlip(next, lang)]);
  return (
    <>
      <PageHead title={OPEN_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(pageNow())) !== null}>
        <OpenAccount email={ctx.access.label} hasEmail={ctx.access.email !== null} invites={invites} words={OPEN_WORDS[lang]} asked={asked} {...(next ? { next } : {})} />
      </WindowLang>
    </>
  );
}
