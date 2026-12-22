'use client';

import { type ReactNode, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ClientLinkState } from '@inrp2p/quotes';
import type { DeskPage } from '@inrp2p/traders';
import { Trouble } from '../../../components/door/Trouble.tsx';
import a from '../../../components/door/ask.module.css';
import { useCommand } from '../../../components/useCommand.tsx';
import type { DeskWords } from '../../../content/window/desks.ts';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import type { LinkWords } from '../../../content/window/links.ts';
import { takeDeskLinkAction } from '../../../server/actions/desk-deals.ts';
import { Key } from '../../(client)/_window/Key.tsx';
import { useTop } from '../../(client)/_window/useTop.ts';
import { useLang } from '../../../components/window/words.tsx';
import { sentence } from '../../(client)/desk/_ui/format.ts';
import { RanOut } from '../../(client)/desks/_ui/slips.tsx';
import { AddPlace, useAdding } from '../../(client)/exchange/AddPlace.tsx';
import { MoneyTo } from '../../(client)/exchange/MoneyTo.tsx';
import type { Places } from '../../(client)/exchange/places.ts';
import type { Landing } from '../../(client)/exchange/print.ts';
import { PriceSlip } from '../../(client)/exchange/PriceSlip.tsx';
import type { Who } from '../../(client)/exchange/SellForm.tsx';
import { useServerClock } from '../../(client)/exchange/useServerClock.ts';
import { DealBoard, DealSlip, OverSlip, overOf } from './DealBoard.tsx';

/**
 * A deal link, taken by a signed-in client (ADR 0020 §2.9): the deal, where the client's money lands, and "Take this
 * deal" — which makes it the client's alone and returns a firm price at the link's rate, held for three minutes. Then the
 * acceptance that opens the trade. Someone else's, expired or revoked links say so.
 */
export function LinkTakeScreen({ token, state, desk, to, places, anyWallet, who, now: serverNow, words, how, held, slip }: {
  token: string;
  state: ClientLinkState;
  desk: DeskPage | null;
  /** Where the held price's money goes. */
  to: Landing | null;
  places: Places;
  anyWallet: boolean;
  who: Who & { readonly canAccept: boolean };
  now: string;
  words: LinkWords['deal'];
  how: LinkWords['how'];
  held: DeskWords['held'];
  slip: Pick<ExchangeWords, 'form' | 'quote'>;
}) {
  const router = useRouter();
  const lang = useLang();
  const now = useServerClock(serverNow, true);
  const { run, busy: sending, error, dialog } = useCommand();
  // The price is the page's own, drawn again by the server: the key is busy until it is here.
  const [coming, startComing] = useTransition();
  const busy = sending || coming;
  const { link, liveQuote } = state;
  useTop(liveQuote?.ref ?? null);
  const sell = link.direction === 'SELL_USDT';
  const [picked, setPicked] = useState('');
  const sheet = useAdding(places.banks.length + places.wallets.length);

  const options = sell ? places.banks : places.wallets;
  const place = (options.find((o) => o.id === (picked || to?.id)) ?? options[0])?.id ?? '';
  const left = Date.parse(link.expiresAt) - now;
  const over = liveQuote ? null : overOf(link, left, state.mine);
  // Buying, the client pays from an account of its own that is on file: none yet, the deal is not taken (ADR 0029).
  const noPayFrom = !sell && places.payFrom.length === 0;
  const prices = `/desks/${link.desk.handle}`;
  const holds = liveQuote?.expiresAt ? Date.parse(liveQuote.expiresAt) - now : left;

  const take = async () => {
    const out = await run(words.take, (key) => takeDeskLinkAction({ token, ...(sell ? { bankAccountId: place } : { walletId: place }) }, key));
    if (out.ok) startComing(() => router.refresh());
  };

  let slipNow: ReactNode;
  if (liveQuote && holds > 0) slipNow = <PriceSlip quote={liveQuote} to={to?.name ?? ''} title={held.title} canAccept={who.canAccept} words={slip.quote} />;
  else if (liveQuote) slipNow = <RanOut quote={liveQuote} words={held} busy={busy} error={error} onAgain={() => void take()} />;
  else if (over) slipNow = <OverSlip link={link} over={over} words={words} prices={prices} />;
  else {
    slipNow = (
      <DealSlip link={link} now={now} words={words} lang={lang}>
        <div className={a.place}>
          <MoneyTo sell={sell} places={places} value={place} onPick={setPicked} canAdd={who.isAdmin} clientName={who.clientName} onAdd={sheet.add} words={slip.form} />
        </div>
        <div className={a.go}>
          {error ? <Trouble>{sentence(error)}</Trouble> : null}
          {place === '' || noPayFrom ? (
            <Key disabled={!who.isAdmin} onClick={() => sheet.add(place === '' && !sell ? 'wallet' : 'bank')}>
              {place === '' && !sell ? slip.form.goWallet : slip.form.goBank}
            </Key>
          ) : (
            <Key busy={busy} busyLabel={words.take} onClick={() => void take()}>
              {words.take}
            </Key>
          )}
          <p className={a.under}>{words.yours}</p>
        </div>
      </DealSlip>
    );
  }

  return (
    <DealBoard link={link} desk={desk} over={over} left={Math.max(0, holds)} words={words} how={how} prices={prices}>
      {slipNow}
      <AddPlace sheet={sheet} sell={sell} who={who} first={{ bank: places.banks.length === 0, wallet: !anyWallet }} next="deal" />
      {dialog}
    </DealBoard>
  );
}
