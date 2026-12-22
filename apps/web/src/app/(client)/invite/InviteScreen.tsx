'use client';

import { type ReactNode, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Money } from '@inrp2p/kernel';
import type { BhaiState } from '@inrp2p/robot';
import { formatUsdtHeadline } from '@inrp2p/ui/format';
import { Steps } from '../../../components/door/Side.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { Slip, Tick } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import { CopyKey } from '../../../components/window/copy.tsx';
import w from '../../../components/window/window.module.css';
import type { InviteWords } from '../../../content/window/invite.ts';
import { dayMonth } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { requestBhaiPayoutAction } from '../../../server/actions/bhai.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board } from '../_window/Board.tsx';
import { Tether } from '../_window/Figure.tsx';
import { Key } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import i from './invite.module.css';

const tether = (amount: string) => formatUsdtHeadline(Money.parse(amount, 'USDT'), { unit: false });
const some = (amount: string) => /[1-9]/.test(amount);
const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
const never = () => () => {};

/**
 * Bring a bhai (ADR 0039): what the person's link is worth, over a pink stub with the link itself — the copy of the slip
 * that is given away. Sending it tears the stub off. What came from it is on a slip of its own, once anything has.
 */
export function InviteScreen({ state, link, pct, words: x }: { state: BhaiState; link: string | null; pct: string; words: InviteWords }) {
  const { inKit } = useWindow();
  const [torn, setTorn] = useState(false);
  const canShare = useSyncExternalStore(never, () => typeof navigator.share === 'function', () => false);

  if (!state.enabled || !link) {
    return (
      <Board
        picture={<Window words="SOON" inKit={inKit} />}
        left={<Steps title={x.how.title} lines={x.how.lines.map(([line, note], n) => [line, n === 2 ? x.soon.earn : note] as const)} />}
        right={<BhaiSlip says={x.soon.says} />}
      >
        <Slip>
          <p className={w.title} aria-hidden="true">
            {x.title}
          </p>
          <p className={i.soon}>
            <b>{x.soon.title}</b>
            {x.soon.body}
          </p>
        </Slip>
      </Board>
    );
  }

  const terms = { pct, months: state.months };
  const came = state.friends.length > 0 || some(state.earned);
  const says = torn ? x.says.torn : came ? x.says.some : x.says.none;
  const tear = () => setTorn(true);

  return (
    <Board
      picture={<Window face="smile" inKit={inKit} />}
      left={<Steps title={x.how.title} lines={x.how.lines.map(([line, note]) => [line, say(note, terms)] as const)} />}
      right={<BhaiSlip says={says} />}
    >
      <Slip edge={torn ? 'zig' : 'none'}>
        <p className={w.title} aria-hidden="true">
          {x.title}
        </p>
        <p className={`${w.wide} ${i.share}`}>{pct}</p>
        <p className={i.offer}>{say(x.offer, terms)}</p>
      </Slip>
      <section className={i.stub} data-torn={torn || undefined} aria-labelledby="link-title">
        <div className={i.link}>
          <div>
            <h2 id="link-title">{x.stub.over}</h2>
            <p data-testid="bhai-link">{link.replace(/^https?:\/\//, '')}</p>
          </div>
          <CopyKey value={link} label={x.stub.copy} done={x.stub.copied} onCopied={tear} />
        </div>
        <a className={w.key} href={`https://wa.me/?text=${encodeURIComponent(`${x.message} ${link}`)}`} target="_blank" rel="noreferrer" onClick={tear}>
          {x.stub.whatsapp}
        </a>
        <div className={i.pair}>
          <a className={w.key} data-tone="paper" data-size="md" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(x.message.replace(/:$/, ''))}`} target="_blank" rel="noreferrer" onClick={tear}>
            {x.stub.telegram}
          </a>
          {canShare ? (
            <Key
              tone="paper"
              size="md"
              onClick={() => {
                tear();
                void navigator.share({ title: 'INRP2P', text: x.message, url: link }).catch(() => undefined);
              }}
            >
              {x.stub.other}
            </Key>
          ) : null}
        </div>
      </section>
      {came ? <Came state={state} words={x} /> : null}
    </Board>
  );
}

/** What the link has brought: the USDT, the key that sends it to their wallet, and each person and each payment on its line. */
function Came({ state, words: x }: { state: BhaiState; words: InviteWords }) {
  const { lang } = useWindow();
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deals = state.friends.reduce((n, f) => n + f.deals, 0);
  const counted = (n: number) => (n === 0 ? x.people.none : n === 1 ? x.people.one : say(x.people.many, { count: n }));

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    const out = await requestBhaiPayoutAction(crypto.randomUUID());
    setBusy(false);
    if (out.ok) setAsked(say(x.came.asked, { amount: tether(out.result.amount), wallet: short(out.result.address) }));
    else setError(out.message);
  };

  return (
    <Slip className={i.came}>
      <h2 className={w.title}>{x.came.title}</h2>
      {some(state.earned) ? (
        <>
          <Tether value={tether(state.earned)} />
          <p className={i.offer}>{say(state.friends.length === 1 ? x.came.from.one : x.came.from.many, { people: state.friends.length, deals: counted(deals) })}</p>
          <dl className={`${w.fields} ${i.ready}`}>
            <div className={w.field}>
              <dt>{x.came.ready}</dt>
              <dd className={w.num}>{tether(state.available)} USDT</dd>
            </div>
          </dl>
          {asked ? (
            <p className={i.done} role="status">
              <Tick />
              {asked}
            </p>
          ) : state.canWithdraw ? (
            <Key tone="black" busy={busy} busyLabel={x.came.asking} onClick={() => void withdraw()}>
              {say(x.came.withdraw, { wallet: short(state.wallet!.address) })}
            </Key>
          ) : some(state.pending) ? (
            <p className={i.note}>{say(x.came.onWay, { amount: tether(state.pending) })}</p>
          ) : !state.wallet ? (
            <p className={i.note}>
              {x.came.noWallet} <Link href="/destinations">{x.came.addWallet}</Link>
            </p>
          ) : (
            <p className={i.note}>{say(x.came.min, { amount: tether(state.minPayout) })}</p>
          )}
          {error ? <Trouble>{error}</Trouble> : null}
        </>
      ) : (
        <p className={i.offer}>{x.came.from.none}</p>
      )}

      {state.friends.length > 0 ? (
        <Lines title={x.people.title}>
          {state.friends.map((f) => (
            <li key={`${f.name}-${f.joinedAt}`}>
              <time dateTime={f.joinedAt}>{dayMonth(f.joinedAt, lang)}</time>
              <span>
                <b>{f.name}</b>
                {counted(f.deals)} · {say(x.people.until, { date: dayMonth(f.endsAt, lang) })}
              </span>
              <strong className={w.num}>{some(f.earned) ? `+${tether(f.earned)}` : '0'} USDT</strong>
            </li>
          ))}
        </Lines>
      ) : null}
      {state.payouts.length > 0 ? (
        <Lines title={x.payouts.title}>
          {state.payouts.map((p) => (
            <li key={`${p.at}-${p.amount}`}>
              <time dateTime={p.at}>{dayMonth(p.at, lang)}</time>
              <span>
                {p.status === 'PAID' && p.txHash ? (
                  <a href={`https://tronscan.org/#/transaction/${p.txHash}`} target="_blank" rel="noreferrer">
                    {x.payouts.sent}
                  </a>
                ) : p.status === 'PAID' ? (
                  x.payouts.sent
                ) : (
                  x.payouts.onWay
                )}
              </span>
              <strong className={w.num}>{tether(p.amount)} USDT</strong>
            </li>
          ))}
        </Lines>
      ) : null}
    </Slip>
  );
}

function Lines({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${w.part} ${i.lines}`} aria-label={title}>
      <h3>{title}</h3>
      <ul>{children}</ul>
    </section>
  );
}
