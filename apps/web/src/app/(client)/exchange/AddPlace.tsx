'use client';

import { useState } from 'react';
import { AddDestination, type DestinationKind } from '../destinations/AddDestination.tsx';
import type { Who } from './SellForm.tsx';

/**
 * The sheet that adds a bank or a wallet over a slip. Once an account is added the sheet stays until the slip under it
 * has the account printed (`count` is how many it knows of), and goes by itself then, not before.
 */
export function useAdding(count: number) {
  const [adding, setAdding] = useState<DestinationKind | null>(null);
  const [before, setBefore] = useState<number | null>(null);
  if (before !== null && count > before) {
    setBefore(null);
    setAdding(null);
  }
  return { adding, add: setAdding, close: () => setAdding(null), added: () => setBefore(count) };
}

export function AddPlace({ sheet: { adding, close, added }, sell, who, first, next, returnTo }: {
  sheet: ReturnType<typeof useAdding>;
  sell: boolean;
  who: Who;
  /** Which kinds this client has none of yet. */
  first: Readonly<Record<DestinationKind, boolean>>;
  next: 'exchange' | 'deal';
  /** The address of this page with what is written on its slip, for whoever goes to Telegram from the sheet. */
  returnTo?: string;
}) {
  const kind = adding ?? (sell ? 'bank' : 'wallet');
  return <AddDestination open={adding !== null} kind={kind} onClose={close} protection={who.protection} email={who.email} holderName={who.clientName} onAdded={added} next={next} firstOfKind={first[kind]} returnTo={returnTo} />;
}
