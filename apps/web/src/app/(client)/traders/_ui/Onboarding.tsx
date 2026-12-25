import type { ReactNode } from 'react';
import Link from 'next/link';
import type { LevelView } from '@inrp2p/traders';
import { TRADER_TERMS, feeText } from '../../../../content/site.ts';
import w from '../../../../components/window/window.module.css';
import { OwnFront } from '../../_own/OwnFront.tsx';
import { usdt } from './format.ts';
import { levelAsk, startTermsOf } from './levels.ts';
import { Way, type WayStep } from '../../_own/Way.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * First visit: the visitor's own window, shut, with their name already on its sign (DECISIONS D-47) — and beside it what
 * a window here pays and the one way in. Under the counter are the steps to a first order, with the Security Reserve
 * named with its amount before anyone starts, and what to have at hand. The margin band and the fee are the programme's
 * own (`TRADER_TERMS`), never typed here.
 *
 * ADR 0040: where the programme asks for no reserve to start, the way says so in its place — apply, prices, online — and
 * its last step is how the limit grows: the size of a first deal, what completed deals make it, and the reserve as the
 * way to more at once, never as the way in.
 *
 * Whoever Telegram brought may have a window here already, opened by email: `known` is the way back to it, before an
 * application gives this account something to hold (ADR 0026 §6).
 */
export function Onboarding({ name, canApply, reserve, levels, known = null }: { name: string; canApply: boolean; reserve: string | null; levels: readonly LevelView[] | null; known?: ReactNode }) {
  const amount = reserve && /[1-9]/.test(reserve) ? usdt(reserve) : null;
  const start = startTermsOf(levels, reserve);
  const open = start.noReserve && start.startDeal !== null;
  const { low, high } = TRADER_TERMS.margin;
  const steps: WayStep[] = [
    { title: 'Apply', text: `Two minutes: who you are, your bank account and your TRC20 wallet.${open ? ' No deposit: you are approved as soon as they check out.' : ''}` },
    ...(open ? [] : [{ title: 'Send your reserve', text: `${amount ? `${amount} from that wallet.` : 'USDT from that wallet.'} It proves the wallet is yours, and it stays yours.` }]),
    { title: 'Set your prices', text: 'Follow the market by your own margin, and say how much you take on.' },
    { title: 'Open your window', text: 'Orders arrive at your prices. The USDT of each deal waits in escrow until the rupees are confirmed.' },
    ...(open
      ? [
          {
            title: 'Grow your limit',
            text: `Your first deals go up to ${usdt(start.startDeal!)} each.${start.next ? ` After ${levelAsk(start.next.deals, start.next.days)}: ${usdt(start.next.deal)}.` : ''} A reserve raises it at once, whenever you want.`,
          },
        ]
      : []),
  ];
  return (
    <>
      <OwnFront
        title="Traders"
        name={name}
        deskNo={null}
        frame="blue"
        shut
        says={
          <>
            Earn {low}–{high}% on every USDT you sell
          </>
        }
        sub={
          <>
            This window can be yours: your name, your two prices, and orders that come by themselves. INRP2P takes {feeText()} of a deal. The rest is yours.
          </>
        }
        cta={
          canApply ? (
            <>
              <Link className={w.key} data-tone="black" href="/traders/apply">
                Apply now
              </Link>
              {known}
            </>
          ) : null
        }
      />
      <main className={shell.main}>
        <section className={shell.card} aria-label={open ? 'Three steps to your first order, and how your limit grows' : 'Four steps to your first order'}>
          <h2 className={shell.cardTitle}>{open ? 'Three steps to your first order' : 'Four steps to your first order'}</h2>
          <Way steps={steps} now={0} />
        </section>
      </main>
      <aside className={shell.aside} aria-label="What to have ready">
        <section className={shell.card}>
          <h2 className={shell.cardTitle}>Have ready</h2>
          <ul className={t.ready}>
            <li>A bank account in your name</li>
            <li>A TRC20 wallet you hold the key to</li>
            <li>{open ? 'No deposit to start' : amount ? `${amount} for the reserve` : 'USDT for the reserve'}</li>
          </ul>
          {canApply ? null : <p className={shell.info}>An administrator of your account can apply for you.</p>}
        </section>
      </aside>
    </>
  );
}
