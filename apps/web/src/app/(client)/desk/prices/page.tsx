import { redirect } from 'next/navigation';
import { deskPricing, deskWorkspace } from '@inrp2p/traders';
import { memberPage } from '../../../../server/client.ts';
import { PricesEditor } from './PricesEditor.tsx';

export const dynamic = 'force-dynamic';

/** The desk's prices: what it pays a client for USDT and what it asks for it, with limits and how long they hold. */
export default async function DeskPricesPage() {
  const ctx = await memberPage();
  const ws = await deskWorkspace(ctx.db, ctx.actor.userId);
  if (!ws.desk) redirect('/desk');
  const pricing = await deskPricing(ctx.db, ctx.actor.userId);
  return <PricesEditor desk={ws.desk} pricing={pricing} canCommit={ws.canCommit} />;
}
