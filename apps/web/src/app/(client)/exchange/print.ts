import type { ClientDestinations } from '@inrp2p/portal';
import { shortenAddress } from '@inrp2p/ui/format';

/** Where a deal's money lands, named the way a person knows it: `HDFC Bank ••8219`, or their wallet's two ends. */
export function placeOf(masked: string, destinations: ClientDestinations): string {
  const bank = destinations.banks.find((b) => masked.includes(b.last4) && masked.includes(b.bankName));
  if (bank) return `${bank.bankName} ••${bank.last4}`;
  const wallet = destinations.wallets.find((v) => masked.includes(v.address.slice(-4)));
  if (wallet) return shortenAddress(wallet.address, 4, 4);
  return masked.replace(/^TRC20 · /, '').replace('•••• ', '••');
}

/** A rate to the paisa, cut and never rounded up: `102.5534` → `102.55`. */
export function paise(rate: string | null | undefined): string | null {
  if (!rate) return null;
  const [whole = '0', fraction = ''] = rate.split('.');
  return `${whole}.${`${fraction}00`.slice(0, 2)}`;
}
