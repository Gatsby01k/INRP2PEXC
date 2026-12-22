import { traderHome, traderNetworkHome } from '@inrp2p/traders';
import { rememberTraderAcquisition } from '../../../server/acquisition-app.ts';
import { workspacePage } from '../../../server/client.ts';
import { ORDER_WORDS } from '../../../content/window/orders.ts';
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
  // Until an account has a name of its own the sign over the window keeps the place for it (someone new is known by an email).
  const name = ctx.access.kind === 'MEMBER' ? ctx.access.member.clientName : (ctx.access.name ?? '@');
  const { offer, step } = ORDER_WORDS.en;
  return <TradersHome home={home} network={network} name={name.includes('@') ? 'Your name here' : name} words={{ offer, step }} />;
}
