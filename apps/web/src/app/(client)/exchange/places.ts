import type { ClientDestinations } from '@inrp2p/portal';
import { shortenAddress } from '@inrp2p/ui/format';

/** An account a deal's money comes to or leaves from, as a slip prints it. */
export interface Place {
  readonly id: string;
  /** `HDFC Bank ••8219`, a wallet's two ends, a UPI ID. */
  readonly name: string;
  /** Whose it is, or what its owner calls it: said where there is more than one to choose from. */
  readonly meta: string;
  /** The bank, for its own colours; a wallet has none. */
  readonly bank?: { readonly name: string; readonly ifsc: string };
}

export interface Places {
  readonly banks: readonly Place[];
  readonly wallets: readonly Place[];
  /** What a buyer may say it paid from: its bank accounts and its live UPI IDs (ADR 0029). */
  readonly payFrom: readonly Place[];
}

/** A client's own accounts, as every slip that pays into one offers them. */
export function placesOf({ banks, wallets, upiIds }: ClientDestinations): Places {
  const own = banks.map((b) => ({ id: b.id, name: `${b.bankName} ••${b.last4}`, meta: b.holderName, bank: { name: b.bankName, ifsc: b.ifsc } }));
  return {
    banks: own,
    wallets: wallets.filter((v) => v.purpose !== 'SOURCE').map((v) => ({ id: v.id, name: shortenAddress(v.address, 6, 6), meta: v.label })),
    payFrom: [...own, ...upiIds.filter((u) => u.status === 'ACTIVE').map((u) => ({ id: u.id, name: u.vpa, meta: u.verifiedName ?? u.holderName }))],
  };
}
