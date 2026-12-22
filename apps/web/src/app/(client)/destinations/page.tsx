import { clientDestinations } from '@inrp2p/portal';
import { businessNow } from '@inrp2p/quotes';
import { dayOf } from '@inrp2p/robot/super-over';
import { BANK_WORDS } from '../../../content/window/bank.ts';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { currentLang } from '../../../i18n/server.ts';
import { clientPage, protectionOfRequest, workspaceContext } from '../../../server/client.ts';
import { matchOn } from '../_play/match.ts';
import { WindowLang } from '../../../components/window/words.tsx';
import { PageHead } from '../_workspace/PageHead.tsx';
import { DestinationsScreen } from './DestinationsScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * Bank and wallet — where this client's money is allowed to go: rupees to their bank accounts and UPI IDs, USDT to their
 * wallets.
 *
 * An administrator adds and archives them here, each change a sensitive client-admin action confirmed by a factor other
 * than the one they signed in with (ADR 0026, D-08), and adds a second factor here if they have none yet; the desk can
 * still make the same changes through `client_bank:add` and `client_wallet:manage`. Who may accept quotes is on Account.
 */
export default async function DestinationsPage() {
  const ctx = await clientPage();
  const [destinations, protection, who, now, lang] = await Promise.all([
    clientDestinations(ctx.db, ctx.access.clientId, { includeArchived: true }),
    protectionOfRequest(),
    workspaceContext().then((c) => c.access),
    businessNow(ctx.db),
    currentLang(),
  ]);

  return (
    <>
      <PageHead title={BANK_WORDS[lang].title} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(now.getTime())) !== null}>
        <DestinationsScreen
          destinations={destinations}
          clientName={ctx.access.clientName}
          email={who.label}
          isAdmin={ctx.access.role === 'CLIENT_ADMIN'}
          protection={protection}
          words={BANK_WORDS[lang]}
        />
      </WindowLang>
    </>
  );
}
