'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ClientDestinations, ClientWallet } from '@inrp2p/portal';
import { shortenAddress } from '@inrp2p/ui/format';
import { BankMark, ImpsMark, TronMark, UpiMark, UsdtOnTron } from '../../../components/PayMarks.tsx';
import { Slip } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { BankWords } from '../../../content/window/bank.ts';
import { say } from '../../../i18n/lang.ts';
import type { Protection } from '../../../server/client.ts';
import { readiness } from '../_assistant/model.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board } from '../_window/Board.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { ChevronDownIcon } from '../_workspace/icons.tsx';
import { SecondFactor } from '../_workspace/SecondFactor.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { AddDestination, type DestinationKind } from './AddDestination.tsx';
import { ArchiveDialog, type ArchiveTarget } from './ArchiveDialog.tsx';
import { AddKey, Leaf, List, NoneYet, Wallet } from './parts.tsx';
import { UpiIds } from './UpiIds.tsx';
import d from './destinations.module.css';

const live = (s: ClientWallet['status']) => s === 'ACTIVE' || s === 'PENDING_REVIEW';

/**
 * Bank and wallet: where this client's money is allowed to go, on one slip. A bank account is printed as the cheque leaf
 * it is known by, a UPI ID under the mark it is paid with, a wallet with its coin. An administrator adds one with the key
 * under each list and archives one from its menu, each change confirmed by a factor other than the sign-in (ADR 0026,
 * D-08); anyone else is told who can. Archived ones are kept, folded away (S8: archived, never edited). The account
 * number a client gave is never shown back: the server seals it and keeps the last four (D-09).
 */
export function DestinationsScreen({ destinations, clientName, email, isAdmin, protection, words: x }: { destinations: ClientDestinations; clientName: string; email: string; isAdmin: boolean; protection: Protection; words: BankWords }) {
  const router = useRouter();
  const { inKit } = useWindow();
  const [adding, setAdding] = useState<DestinationKind | null>(null);
  const [lastKind, setLastKind] = useState<DestinationKind>('bank');
  const [archiving, setArchiving] = useState<ArchiveTarget | null>(null);
  const [securing, setSecuring] = useState(false);
  const ready = readiness(destinations);
  const banks = destinations.banks.filter((b) => live(b.status));
  const wallets = destinations.wallets.filter((v) => live(v.status));
  const goneBanks = destinations.banks.filter((b) => !live(b.status));
  const goneWallets = destinations.wallets.filter((v) => !live(v.status));
  const askAdmin = say(x.askAdmin, { name: clientName });
  const none = !ready.sell && !ready.buy;
  const says = ready.sell && ready.buy ? x.says.both : ready.sell ? x.says.sell : ready.buy ? x.says.buy : isAdmin ? x.says.none : x.says.viewer;
  const lockBody = protection.email ? x.lock.body : x.lock.bodyEmail;

  const add = (kind: DestinationKind) => {
    setLastKind(kind);
    setAdding(kind);
  };

  return (
    <>
      <Board
        picture={<Window face={none ? 'smile' : 'down'} inKit={inKit} />}
        left={
          <div className={d.beside}>
            {protection.canConfirm ? null : (
              <section className={d.lock} aria-labelledby="security-title">
                <h2 id="security-title">{x.lock.title}</h2>
                <p>{lockBody}</p>
                <button type="button" className={w.key} data-tone="black" data-size="md" onClick={() => setSecuring(true)}>
                  {x.lock.key}
                </button>
              </section>
            )}
            <Ways words={x} />
          </div>
        }
        right={
          <BhaiSlip says={{ led: says[0], line: says[1] }}>
            {none ? null : (
              <Link className={`${w.key} ${d.price}`} data-size="md" href="/exchange">
                {x.price}
              </Link>
            )}
          </BhaiSlip>
        }
      >
        <Slip>
          <p className={w.title} aria-hidden="true">
            {x.title}
          </p>

          <List id="banks-title" title={x.banks.title} about={x.banks.about} add={isAdmin ? <AddKey onClick={() => add('bank')}>{x.banks.add}</AddKey> : null}>
            {banks.map((b) => (
              <Leaf key={b.id} bank={b} words={x} onArchive={isAdmin && b.status === 'ACTIVE' ? () => setArchiving({ kind: 'bank', id: b.id, name: `${b.bankName} •••• ${b.last4}` }) : undefined} />
            ))}
            {banks.length === 0 ? <NoneYet>{isAdmin ? x.banks.none : `${x.banks.none} ${askAdmin}`}</NoneYet> : null}
          </List>

          <UpiIds upiIds={destinations.upiIds} isAdmin={isAdmin} holderName={banks.find((b) => b.status === 'ACTIVE')?.holderName ?? clientName} clientName={clientName} />

          <List id="wallets-title" title={x.wallets.title} about={x.wallets.about} add={isAdmin ? <AddKey onClick={() => add('wallet')}>{x.wallets.add}</AddKey> : null}>
            {wallets.map((v) => (
              <Wallet key={v.id} wallet={v} words={x} onArchive={isAdmin && v.status === 'ACTIVE' ? () => setArchiving({ kind: 'wallet', id: v.id, name: v.label }) : undefined} />
            ))}
            {wallets.length === 0 ? <NoneYet>{isAdmin ? x.wallets.none : `${x.wallets.none} ${askAdmin}`}</NoneYet> : null}
          </List>

          {goneBanks.length + goneWallets.length > 0 ? (
            <details className={d.gone}>
              <summary>
                <ChevronDownIcon />
                {x.archived} <span className={w.num}>{goneBanks.length + goneWallets.length}</span>
              </summary>
              <ul>
                {goneBanks.map((b) => (
                  <li key={b.id}>
                    <BankMark ifsc={b.ifsc} name={b.bankName} size={34} />
                    <span>
                      <b>
                        {b.bankName} <span className={w.num}>•••• {b.last4}</span>
                      </b>
                      <small>{b.holderName}</small>
                    </span>
                    <small>{b.status === 'REJECTED' ? x.state.refused : x.state.archived}</small>
                  </li>
                ))}
                {goneWallets.map((v) => (
                  <li key={v.id}>
                    <UsdtOnTron size={34} />
                    <span>
                      <b>{v.label}</b>
                      <small className={w.num}>{shortenAddress(v.address, 6, 6)}</small>
                    </span>
                    <small>{v.status === 'REJECTED' ? x.state.refused : x.state.archived}</small>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {protection.canConfirm ? <p className={`${w.hatch} ${d.sealed}`}>{say(x.lock.on, { ways: confirmWays(protection, x) })}</p> : null}
        </Slip>
      </Board>

      <AddDestination
        open={adding !== null}
        kind={adding ?? lastKind}
        onClose={() => setAdding(null)}
        protection={protection}
        email={email}
        holderName={clientName}
        firstOfKind={(adding ?? lastKind) === 'bank' ? banks.length === 0 : wallets.length === 0}
      />
      <ArchiveDialog target={archiving} onClose={() => setArchiving(null)} />
      <Sheet open={securing} onClose={() => setSecuring(false)} eyebrow={x.title} title={x.lock.sheet} description={lockBody}>
        <SecondFactor
          protection={protection}
          email={email}
          returnTo="/destinations"
          onDone={() => {
            setSecuring(false);
            router.refresh();
          }}
        />
      </Sheet>
    </>
  );
}

/** Where this session's confirmation codes can come from, in words: everything but the factor it was opened with. */
function confirmWays(p: Protection, x: BankWords): string {
  const ways = [
    ...(p.telegram === 'LINKED' && p.signInMethod !== 'TELEGRAM' ? [x.factor.telegram] : []),
    ...(p.signInMethod !== 'EMAIL' ? [x.factor.email] : []),
    ...(p.authenticator ? [x.factor.app] : []),
  ];
  return ways.length > 1 ? `${ways.slice(0, -1).join(', ')} ${x.factor.or} ${ways.at(-1)}` : (ways[0] ?? x.factor.app);
}

/** Beside the slip: how fast each rail is, by the mark it is known by. */
function Ways({ words: x }: { words: BankWords }) {
  const word = (name: string) => <b className={d.wayWord}>{name}</b>;
  return (
    <section className={d.ways} aria-labelledby="ways-title">
      <h2 id="ways-title">{x.ways.title}</h2>
      <dl>
        <div>
          <dt>
            <UpiMark />
            <span className="ix-visually-hidden">UPI</span>
          </dt>
          <dd>{x.ways.upi}</dd>
        </div>
        <div>
          <dt>
            <ImpsMark />
            <span className="ix-visually-hidden">IMPS</span>
          </dt>
          <dd>{x.ways.imps}</dd>
        </div>
        <div>
          <dt>{word('NEFT')}</dt>
          <dd>{x.ways.neft}</dd>
        </div>
        <div>
          <dt>{word('RTGS')}</dt>
          <dd>{x.ways.rtgs}</dd>
        </div>
        <div>
          <dt>
            <TronMark size={18} />
            {word('TRC20')}
          </dt>
          <dd>{x.ways.tron}</dd>
        </div>
      </dl>
    </section>
  );
}
