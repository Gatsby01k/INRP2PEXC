import { cookies } from 'next/headers';
import { deskNameState, traderHome, traderNetworkHome } from '@inrp2p/traders';
import { DESK_NAME_COOKIE, deskNameOnSign, isDeskName } from '../../../components/desk-name.ts';
import { rememberTraderAcquisition } from '../../../server/acquisition-app.ts';
import { workspacePage } from '../../../server/client.ts';
import { publicOrigin } from '../../../server/site.ts';
import { OPEN_WORDS } from '../../../content/window/open-account.ts';
import { ORDER_WORDS } from '../../../content/window/orders.ts';
import { KnownAccount } from '../_workspace/KnownAccount.tsx';
import { TradersHome } from './TradersHome.tsx';

export const dynamic = 'force-dynamic';

/**
 * Traders — providing INR or USDT capacity to INRP2P. There is no public order board: orders are assigned privately,
 * one trader per order, and a trader sees only its own orders at its own rates. Everything on the screen comes from
 * the trader projection (`@inrp2p/traders` views), which carries nothing about the client on the other side.
 */
export default async function TradersPage() {
  const ctx = await workspacePage();
  const home = await traderHome(ctx.db, ctx.actor.userId);
  // Someone who came from `inrp2p.com/traders` and has not applied yet: where they came from is tied to them (migration 0053).
  if (home.state === 'NONE') await rememberTraderAcquisition(ctx.actor.userId);
  const network = home.state === 'NONE' ? null : await traderNetworkHome(ctx.db, ctx.actor.userId);
  // The address somebody typed on the trader page is not lost on the way to it (ADR 0052, D-52): its name is over their
  // window until that window is open, and the address itself stands by their steps while it is free and they have no page.
  const typed = (await cookies()).get(DESK_NAME_COOKIE)?.value;
  const claim = typed && isDeskName(typed) && !home.desk ? typed : null;
  const free = claim !== null && (home.state === 'UNDER_REVIEW' || home.state === 'APPROVED') && (await deskNameState(ctx.db, claim)) === 'FREE';
  // Until an account has a name of its own the sign keeps the place for it (someone new is known by an email).
  const name = ctx.access.kind === 'MEMBER' ? ctx.access.member.clientName : (ctx.access.name ?? '@');
  const { offer, step } = ORDER_WORDS.en;
  return (
    <TradersHome
      home={home}
      network={network}
      name={name.includes('@') ? 'Your name here' : name}
      claim={claim ? { sign: deskNameOnSign(claim), address: free ? `${(await publicOrigin()).replace(/^https?:\/\//, '')}/${claim}` : null } : null}
      known={ctx.access.kind !== 'MEMBER' && ctx.access.email === null ? <KnownAccount eyebrow="Traders" words={OPEN_WORDS.en.known} next="/traders" /> : null}
      words={{ offer, step }}
    />
  );
}
