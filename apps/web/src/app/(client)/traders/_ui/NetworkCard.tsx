import Link from 'next/link';
import type { TraderNetworkView } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { trx } from './format.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * The network deposit when it stops orders: the TRX that pays TRON for the USDT the exchange sends on this trader's
 * orders has run too low for a new one. On GasFree (ADR 0022) each deal pays its own network, and there is nothing to say.
 */
export function NetworkCard({ network }: { network: TraderNetworkView }) {
  if (network.mode === 'GASFREE') return null;
  return (
    <section className={network.short ? t.slip : shell.card} data-tone={network.short ? 'urgent' : undefined} aria-labelledby="network-title">
      <h2 id="network-title" className={network.short ? t.when : shell.cardTitle}>
        {network.short ? 'Add TRX to take new orders' : 'Network deposit'}
      </h2>
      <p className={t.about}>
        <span>
          {network.short
            ? network.perOrder
              ? `Each order holds up to ${trx(network.perOrder)} until it finishes, and ${trx(network.available)} is free now.`
              : 'Network fees are being updated. New orders resume shortly.'
            : `${trx(network.available)} free. It pays TRON for the USDT sent on your orders.`}
        </span>
      </p>
      <div className={t.keys}>
        <Link className={w.key} data-tone={network.short ? 'black' : 'paper'} data-size="md" href="/traders/network">
          {network.short ? 'Add TRX' : 'Manage'}
        </Link>
      </div>
    </section>
  );
}
