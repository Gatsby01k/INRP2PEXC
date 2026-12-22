import type { ClientDestinations } from '@inrp2p/portal';
import { shortenAddress } from '@inrp2p/ui/format';

/** Where a deal's money lands: which of the person's own it is, and its name. */
export interface Landing {
  /** Null when it is on their file no more: the deal still says where it pays, and nothing can be asked for there again. */
  readonly id: string | null;
  /** The way they know it: `HDFC Bank ••8219`, or their wallet's two ends. */
  readonly name: string;
}

export function landingOf(masked: string, destinations: ClientDestinations): Landing {
  const bank = destinations.banks.find((b) => masked.includes(b.last4) && masked.includes(b.bankName));
  if (bank) return { id: bank.id, name: `${bank.bankName} ••${bank.last4}` };
  const wallet = destinations.wallets.find((v) => masked.includes(v.address.slice(0, 3)) && masked.includes(v.address.slice(-4)));
  if (wallet) return { id: wallet.id, name: shortenAddress(wallet.address, 4, 4) };
  return { id: null, name: masked.replace(/^TRC20 · /, '').replace('•••• ', '••') };
}

export const placeOf = (masked: string, destinations: ClientDestinations): string => landingOf(masked, destinations).name;

/** A rate to the paisa, cut and never rounded up: `102.5534` → `102.55`. */
export function paise(rate: string | null | undefined): string | null {
  if (!rate) return null;
  const [whole = '0', fraction = ''] = rate.split('.');
  return `${whole}.${`${fraction}00`.slice(0, 2)}`;
}
