'use client';

import { type ReactNode, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ClientDeskDeal, ClientQuoteView } from '@inrp2p/quotes';
import type { DeskPage } from '@inrp2p/traders';
import { DOWN, Shopfront } from '../../../../components/door/Shopfront.tsx';
import { Pile, Steps } from '../../../../components/door/Side.tsx';
import { useCommand } from '../../../../components/useCommand.tsx';
import { frameOf } from '../../../../components/window/OwnWindow.tsx';
import { visorTime } from '../../../../components/window/Window.tsx';
import type { DeskWords } from '../../../../content/window/desks.ts';
import type { ExchangeWords } from '../../../../content/window/exchange.ts';
import type { LinkWords } from '../../../../content/window/links.ts';
import { say } from '../../../../i18n/lang.ts';
import { requestDeskPriceAction } from '../../../../server/actions/desk-deals.ts';
import { Board, Corner } from '../../_window/Board.tsx';
import { Key, Keys } from '../../_window/Key.tsx';
import { RateBoard } from '../../_window/RateBoard.tsx';
import { useTop } from '../../_window/useTop.ts';
import { useWindow } from '../../../../components/window/words.tsx';
import type { Side } from '../../exchange/figures.ts';
import type { Places } from '../../exchange/places.ts';
import { PriceSlip } from '../../exchange/PriceSlip.tsx';
import { type Landing, paise } from '../../exchange/print.ts';
import type { Who } from '../../exchange/SellForm.tsx';
import { useServerClock } from '../../exchange/useServerClock.ts';
import { DealsHere } from '../_ui/DealsHere.tsx';
import { type DeskDraft, DeskForm } from '../_ui/DeskForm.tsx';
import { DeskSlip } from '../_ui/DeskSlip.tsx';
import { RanOut, ShutSlip } from '../_ui/slips.tsx';
import { type Way, plain } from '../_ui/deal.ts';

export interface DeskDealProps {
  readonly desk: DeskPage;
  readonly blocked: boolean;
  readonly maxDeal: string | null;
  readonly liveQuote: ClientQuoteView | null;
  /** Where the held price's money goes. The next price goes there too, unless the client picks another place. */
  readonly to: Landing | null;
  readonly deals: readonly ClientDeskDeal[];
  readonly places: Places;
  readonly anyWallet: boolean;
  readonly who: Who & { readonly canAccept: boolean };
  readonly start: { readonly direction: Way | null; readonly fixed: Side; readonly amount: string };
  readonly now: string;
  readonly serial: string;
  readonly words: { readonly desk: DeskWords; readonly slip: Pick<ExchangeWords, 'tabs' | 'form' | 'quote'>; readonly how: LinkWords['how']; readonly about: LinkWords['deal']['desk'] };
}

/**
 * A deal at a trader's own window (ADR 0020), as its client sees it: the trader's colour and name in lights, the slip to
 * write at the trader's rate, then the price held for a minute, with the seconds on Bhai's visor. The price a client
 * holds is the server's: after asking, the page is drawn again from it, so a reload shows the same price with the same
 * time left. Closed, or not dealing with this client, the shutter is down and says so.
 */
export function DeskDealScreen({ desk, blocked, maxDeal, liveQuote, to, deals, places, anyWallet, who, start, now: serverNow, serial, words: { desk: x, slip, how, about } }: DeskDealProps) {
  const router = useRouter();
  const { inKit } = useWindow();
  const now = useServerClock(serverNow, liveQuote !== null);
  const { run, busy: sending, error, dialog } = useCommand();
  // The price is the page's own, drawn again by the server: the key is busy until it is here.
  const [coming, startComing] = useTransition();
  const busy = sending || coming;
  const name = desk.displayName;
  const [draft, setDraft] = useState<DeskDraft>({
    way: start.direction && desk.prices[start.direction] ? start.direction : (liveQuote?.direction ?? (desk.prices.SELL_USDT ? 'SELL_USDT' : 'BUY_USDT')),
    fixed: start.fixed,
    amount: start.amount || (liveQuote ? plain(liveQuote.base.amount) : ''),
  });
  /** The price put aside to write another amount. The next one has a number of its own, and is shown by itself. */
  const [aside, setAside] = useState<string | null>(null);
  const [pad, setPad] = useState<Side | null>(null);

  const ask = async (deal: DeskDraft, place: string) => {
    const out = await run(x.form.go, (key) =>
      requestDeskPriceAction({ handle: desk.handle, direction: deal.way, fixedSide: deal.fixed, amount: deal.amount.replace(/\.$/, ''), ...(deal.way === 'SELL_USDT' ? { bankAccountId: place } : { walletId: place }) }, key),
    );
    if (!out.ok) return;
    setPad(null);
    startComing(() => router.refresh());
  };

  const held = liveQuote !== null && liveQuote.ref !== aside ? liveQuote : null;
  useTop(held?.ref ?? null);
  const left = held?.expiresAt ? Date.parse(held.expiresAt) - now : 0;
  const priced = desk.prices.SELL_USDT !== null || desk.prices.BUY_USDT !== null;
  const shut = held ? null : blocked ? 'blocked' : desk.status !== 'LIVE' ? 'closed' : priced ? null : 'empty';
  const typing = held || shut ? null : pad;
  const way = held?.direction ?? draft.way;
  const rate = held?.clientRate ?? desk.prices[way]?.rate;
  const side = way === 'SELL_USDT' ? 'sell' : 'buy';

  let slipNow: ReactNode;
  if (held && left > 0) {
    slipNow = (
      <PriceSlip
        quote={held}
        to={to?.name ?? ''}
        title={x.held.title}
        canAccept={who.canAccept}
        words={slip.quote}
        under={(taking) => (
          <Keys>
            <Key tone="paper" size="md" onClick={() => setAside(held.ref)} disabled={taking}>
              {x.held.change}
            </Key>
          </Keys>
        )}
      />
    );
  } else if (held) {
    // The same amount, to the same account: one key gives the next price.
    const same: DeskDraft = { way: held.direction, fixed: 'BASE', amount: plain(held.base.amount) };
    const options = held.direction === 'SELL_USDT' ? places.banks : places.wallets;
    const place = options.find((o) => o.id === to?.id);
    slipNow = (
      <RanOut quote={held} words={x.held} busy={busy} error={error} onAgain={place ? () => void ask(same, place.id) : () => setAside(held.ref)}>
        <Keys>
          <Key tone="paper" size="md" onClick={() => setAside(held.ref)} disabled={busy}>
            {x.held.change}
          </Key>
        </Keys>
      </RanOut>
    );
  } else if (shut) {
    const [title, line] = shut === 'blocked' ? x.blocked : shut === 'closed' ? x.shutter : x.noPrices;
    slipNow = <ShutSlip title={say(title, { name })} line={say(line, { name })} label={x.bhai} />;
  } else {
    slipNow = (
      <DeskForm
        name={name}
        prices={desk.prices}
        maxDeal={maxDeal}
        draft={draft}
        onDraft={setDraft}
        places={places}
        place={to?.id ?? null}
        anyWallet={anyWallet}
        who={who}
        serial={serial}
        pad={pad}
        onPad={setPad}
        ask={{ send: (deal, place) => void ask(deal, place), busy, error }}
        words={x}
        slip={slip}
      />
    );
  }

  return (
    <Board
      pad={typing ?? undefined}
      picture={
        <Shopfront
          frame={frameOf(desk.deskNo)}
          {...(typing ? {} : { name, keys: true })}
          words={held ? visorTime(Math.max(0, left)) : null}
          inKit={inKit}
          down={shut === null ? DOWN.open : shut === 'empty' ? DOWN.half : DOWN.closed}
          paint={shut === null || shut === 'empty' ? '' : x.shut}
        />
      }
      rate={rate && !shut ? <RateBoard rate={paise(rate)} label={name} /> : undefined}
      corner={typing ? <Corner onClick={() => setPad(null)} /> : <Corner href="/desks" />}
      left={
        <Pile>
          {deals.length > 0 ? <DealsHere title={x.yours} deals={deals} /> : null}
          {shut ? null : <Steps title={how.title} lines={how[side].map(([line, note]) => [line, say(note, { who: name })] as const)} />}
        </Pile>
      }
      right={<DeskSlip name={name} desk={desk} words={about} prices={x} />}
    >
      {slipNow}
      {dialog}
    </Board>
  );
}
