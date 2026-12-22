'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ClientBankAccount, ClientWallet } from '@inrp2p/portal';
import { CopyButton } from '@inrp2p/ui';
import { shortenAddress } from '@inrp2p/ui/format';
import { BankMark, RailMark, UsdtOnTron, bankTint } from '../../../components/PayMarks.tsx';
import w from '../../../components/window/window.module.css';
import type { BankWords } from '../../../content/window/bank.ts';
import { say } from '../../../i18n/lang.ts';
import pieces from '../_workspace/workspace.module.css';
import { ArchiveIcon, MoreIcon, PlusIcon } from '../_workspace/icons.tsx';
import d from './destinations.module.css';

/**
 * The pieces each list of accounts is printed with: its heading and what it is for, one line or one cheque leaf per
 * account, the key that adds one, and the menu with what is done to one less often. Shared with the trader's settlement
 * page, which shows the same UPI IDs.
 */

export function List({ id, title, about, children, add }: { id: string; title: string; about: string; children: React.ReactNode; add?: React.ReactNode }) {
  return (
    <section className={d.list} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p>{about}</p>
      <ul>{children}</ul>
      {add}
    </section>
  );
}

/** The key at the end of a list that adds one more. */
export function AddKey({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button type="button" className={`${w.key} ${d.add}`} data-tone="paper" data-size="md" onClick={onClick}>
      <PlusIcon />
      {children}
    </button>
  );
}

/** The order a client reads the rails in: the fastest first. */
const RAILS = ['UPI', 'IMPS', 'NEFT', 'RTGS'];

/** A list with nothing in it, and for someone who cannot add to it, who can. */
export function NoneYet({ children }: { children: React.ReactNode }) {
  return <li className={d.none}>{children}</li>;
}

/** What state one is in, stamped beside its name. */
export function State({ tone, children }: { tone: 'done' | 'live' | 'hold' | 'progress'; children: string }) {
  return (
    <span className={pieces.pill} data-tone={tone}>
      {children}
    </span>
  );
}

export interface MenuItem {
  readonly label: string;
  readonly icon: React.ReactNode;
  readonly onSelect: () => void;
  readonly tone?: 'danger';
}

/** What is done to one less often, behind its "more" button: a small menu, closed by Escape or a click elsewhere. */
export function CardMenu({ label, items }: { label: string; items: readonly MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div className={d.menuBox} ref={box}>
      <button
        ref={trigger}
        type="button"
        className={d.more}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <MoreIcon />
      </button>
      {open ? (
        <div className={d.menu} role="menu" id={menuId} aria-label={label}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              data-tone={item.tone}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A bank account as the leaf of its cheque book: the bank and its branch code, who is paid, the account, the rails. */
export function Leaf({ bank: b, words: x, onArchive }: { bank: ClientBankAccount; words: BankWords; onArchive: (() => void) | undefined }) {
  return (
    <li className={d.leaf} style={{ ['--tint' as string]: bankTint(b.ifsc) }}>
      <div className={d.leafTop}>
        <BankMark ifsc={b.ifsc} name={b.bankName} size={42} />
        <span>
          <b>{b.bankName}</b>
          <small>
            IFSC <span className={w.num}>{b.ifsc}</span>
          </small>
        </span>
        {b.status === 'PENDING_REVIEW' ? <State tone="progress">{x.state.checking}</State> : b.status === 'REJECTED' ? <State tone="hold">{x.state.refused}</State> : b.verified ? <State tone="done">{x.state.verified}</State> : null}
        {onArchive ? <CardMenu label={say(x.more, { name: `${b.bankName} •••• ${b.last4}` })} items={[{ label: x.archive, icon: <ArchiveIcon />, onSelect: onArchive, tone: 'danger' }]} /> : null}
      </div>
      <p className={d.pay}>
        <small>{x.cheque.pay}</small>
        <b>{b.holderName}</b>
      </p>
      <div className={d.leafFoot}>
        <p className={d.account}>
          <small>{x.cheque.account}</small>
          <b className={w.num}>
            <span aria-hidden="true">••••</span> {b.last4}
          </b>
        </p>
        <span className={d.rails}>
          {RAILS.filter((r) => b.rails.includes(r)).map((r) => (
            <RailMark key={r} rail={r} />
          ))}
        </span>
      </div>
    </li>
  );
}

/** A wallet: its coin on its chain, the name it was given, the address to check, and what it is used for. */
export function Wallet({ wallet: v, words: x, onArchive }: { wallet: ClientWallet; words: BankWords; onArchive: (() => void) | undefined }) {
  const uses = v.purpose === 'DESTINATION' ? x.receives : v.purpose === 'SOURCE' ? x.sends : `${x.receives} · ${x.sends}`;
  return (
    <li className={d.row}>
      <UsdtOnTron size={42} />
      <div>
        <b>{v.label}</b>
        <span className={d.address}>
          <span className={w.num} title={v.address}>
            {shortenAddress(v.address, 6, 6)}
          </span>
          <span className="ix-visually-hidden"> {v.address}</span>
          <CopyButton value={v.address} label={say(x.copyAddress, { name: v.label })} />
        </span>
        <small>{uses}</small>
      </div>
      <span className={d.rowEnd}>
        {v.status === 'PENDING_REVIEW' ? <State tone="progress">{x.state.checking}</State> : v.status === 'REJECTED' ? <State tone="hold">{x.state.refused}</State> : null}
        {onArchive ? <CardMenu label={say(x.more, { name: v.label })} items={[{ label: x.archive, icon: <ArchiveIcon />, onSelect: onArchive, tone: 'danger' }]} /> : null}
      </span>
    </li>
  );
}
