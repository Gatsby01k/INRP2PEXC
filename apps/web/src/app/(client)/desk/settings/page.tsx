import { redirect } from 'next/navigation';
import { deskPriceViews, deskWorkspace } from '@inrp2p/traders';
import { memberPage } from '../../../../server/client.ts';
import { publicOrigin } from '../../../../server/site.ts';
import { DeskSettings } from './DeskSettings.tsx';

export const dynamic = 'force-dynamic';

/** The desk's page: how clients see it, its name and description, its address, and whether it takes deals. */
export default async function DeskSettingsPage() {
  const ctx = await memberPage();
  const ws = await deskWorkspace(ctx.db, ctx.actor.userId);
  if (!ws.desk) redirect('/desk');
  const prices = await deskPriceViews(ctx.db, ws.desk.id);
  const host = (await publicOrigin()).replace(/^https?:\/\//, '');
  return <DeskSettings desk={ws.desk} prices={prices} host={host} canAdmin={ws.canAdmin} approved={ws.traderStatus === 'APPROVED'} />;
}
