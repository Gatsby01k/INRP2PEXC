import { clientPeople, hasAuthenticator } from '@inrp2p/portal';
import { telegramLinkOf, telegramOf } from '@inrp2p/clients';
import { telegramFromEnv, webPushPublicKey } from '@inrp2p/adapters';
import { businessNow } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { ACCOUNT_WORDS } from '../../../content/window/account.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { currentLang } from '../../../i18n/server.ts';
import { workspacePage } from '../../../server/client.ts';
import { telegramLoginConfigured } from '../../../server/runtime.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { AccountScreen, type AccountTelegram } from './AccountScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * Account & security, for everyone who can sign in — a client, a trader, someone who has not opened an account yet: who
 * is signed in, how they sign in and confirm changes (email, Telegram, an authenticator — ADR 0026), and, for an
 * administrator of an account with the Exchange, who may accept quotes (TD-11).
 */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ telegram?: string | string[]; error?: string | string[] }> }) {
  const ctx = await workspacePage();
  const member = ctx.access.kind === 'MEMBER' ? ctx.access.member : null;
  const exchangeAdmin = member?.exchangeAccess === true && member.role === 'CLIENT_ADMIN';
  const params = await searchParams;
  const state = params.telegram === 'linked' || params.telegram === 'failed' ? params.telegram : null;
  const error = typeof params.error === 'string' && /^[a-z_]{1,64}$/.test(params.error) ? params.error : null;

  const loadTelegram = async (): Promise<AccountTelegram> => {
    if (telegramLoginConfigured()) {
      return { mode: 'LOGIN', view: await telegramOf(ctx.db, ctx.actor.userId, member !== null), ...(state ? { outcome: { state, error } } : {}) };
    }
    // The bot without its Login Widget set up: alerts only, linked by a code sent to the bot (ADR 0020 §2.14).
    if (telegramFromEnv() && member) return { mode: 'ALERTS', view: await telegramLinkOf(ctx.db, ctx.actor.userId) };
    return null;
  };
  const [authenticator, people, telegram, now, lang] = await Promise.all([
    hasAuthenticator(ctx.db, ctx.actor.userId),
    exchangeAdmin ? clientPeople(ctx.db, member.clientId) : Promise.resolve([]),
    loadTelegram(),
    businessNow(ctx.db),
    currentLang(),
  ]);

  return (
    <>
      <PageHead title={ACCOUNT_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <AccountScreen
          name={member?.clientName ?? ctx.access.name}
          label={ctx.access.label}
          email={ctx.access.email}
          role={member?.role ?? null}
          canAccept={member?.exchangeAccess ? member.canAcceptQuotes : null}
          hasAuthenticator={authenticator}
          signInMethod={ctx.signInMethod}
          people={people}
          isAdmin={exchangeAdmin}
          telegram={telegram}
          pushKey={webPushPublicKey(process.env)}
          words={ACCOUNT_WORDS[lang]}
        />
      </WindowLang>
    </>
  );
}
