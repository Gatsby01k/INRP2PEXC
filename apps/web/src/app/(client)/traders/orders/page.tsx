import { traderOrders } from '@inrp2p/traders';
import { ORDER_WORDS } from '../../../../content/window/orders.ts';
import { memberPage } from '../../../../server/client.ts';
import { PageHead } from '../../_workspace/PageHead.tsx';
import { RailTabs } from '../../_workspace/RailTabs.tsx';
import { OrdersScreen } from './OrdersScreen.tsx';

export const dynamic = 'force-dynamic';

const TABS = { active: '/traders/orders', completed: '/traders/orders?tab=completed' } as const;

/** The trader's orders: what is open, and what has finished. Only its own, at its own rates. */
export default async function TraderOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const ctx = await memberPage();
  const selected = tab === 'completed' ? 'completed' : 'active';
  const { rows, counts, now } = await traderOrders(ctx.db, ctx.actor.userId, selected);
  // Bhai reports the orders still open whichever tab is shown, so "nothing in progress" is never said over one.
  const open = selected === 'active' ? rows : (await traderOrders(ctx.db, ctx.actor.userId, 'active')).rows;
  return (
    <>
      <PageHead
        back={{ href: '/traders', label: 'Traders' }}
        title="Orders"
        rail={
          <RailTabs
            label="Orders"
            current={TABS[selected]}
            tabs={[
              { href: TABS.active, label: 'Open', count: counts.active, counts: 'open' },
              { href: TABS.completed, label: 'Finished', count: counts.completed, counts: 'finished' },
            ]}
          />
        }
      />
      <OrdersScreen rows={rows} open={open} counts={counts} tab={selected} serverNow={now} steps={ORDER_WORDS.en.step} />
    </>
  );
}
