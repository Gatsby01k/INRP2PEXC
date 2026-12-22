'use client';

import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Money, Rate } from '@inrp2p/kernel';
import type { QuoteLinkView } from '@inrp2p/quotes';
import { formatRate, rupeesInWords } from '@inrp2p/ui/format';
import { CodeField } from '../../../components/door/CodeField.tsx';
import { DOWN, Shopfront } from '../../../components/door/Shopfront.tsx';
import { BhaiWord, Steps } from '../../../components/door/Side.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { speaking } from '../../../components/door/speaking.ts';
import a from '../../../components/door/ask.module.css';
import { newIntentKey } from '../../../components/useCommand.tsx';
import { Serial, Slip } from '../../../components/window/Slip.tsx';
import { visorTime } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import type { LinkWords } from '../../../content/window/links.ts';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { acceptViaLinkAction, rejectViaLinkAction, requestLinkOtpAction } from '../../../server/actions/link.ts';
import { Board } from '../../(client)/_window/Board.tsx';
import { Rupees } from '../../(client)/_window/Figure.tsx';
import { Key, Keys } from '../../(client)/_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { Options } from '../../(client)/_workspace/Field.tsx';
import { legAmount } from '../../(client)/exchange/amounts.ts';
import { useServerClock } from '../../(client)/exchange/useServerClock.ts';
import { CODE_LENGTH } from '../../sign-in/access.ts';

type Stage =
  | { kind: 'price' }
  | { kind: 'aside' }
  | { kind: 'code'; intent: 'accept' | 'reject' }
  | { kind: 'accepted'; tradeRef: string }
  | { kind: 'rejected' };

/**
 * Two steps, in this order, always: read the price, then prove who you are.
 *
 * The decision is made by the server, in one command, against a code it issued — this slip holds no authority and keeps
 * no secret. It shows masked recipients the server chose, sends the code back, and reports whatever the server answered
 * in the server's own words, because a message that guesses why a code failed is a message that tells an attacker
 * something.
 */
export function QuoteLinkScreen({ view, token, app, words: x, price, how }: { view: QuoteLinkView; token: string; app: string; words: LinkWords['quote']; price: ExchangeWords['quote']; how: LinkWords['how'] }) {
  const { lang, inKit } = useWindow();
  const quote = view.quote;
  const [stage, setStage] = useState<Stage>({ kind: 'price' });
  const sent = quote.status === 'SENT';
  const now = useServerClock(view.serverTime, sent);
  const left = quote.expiresAt ? Date.parse(quote.expiresAt) - now : null;
  const settled = stage.kind === 'accepted' || stage.kind === 'rejected';
  const over = !settled && (quote.status === 'EXPIRED' || (sent && left !== null && left <= 0));
  const open = sent && !over && !settled;

  const side = quote.direction === 'SELL_USDT' ? 'sell' : 'buy';
  const usdt = legAmount(quote.base.amount, 'USDT');
  const until = quote.expiresAt ? clock(quote.expiresAt, lang) : '';
  const says = stage.kind === 'accepted' || quote.status === 'ACCEPTED' ? x.says.done : stage.kind === 'rejected' ? x.says.refused : open ? x.says.open : over ? x.says.over : x.says.closed;
  const reload = () => setStage({ kind: 'price' });

  let slip: ReactNode;
  if (stage.kind === 'accepted') {
    slip = <Told key="accepted" title={x.done.title} body={say(x.done.body[side], { ref: stage.tradeRef })} href={speaking(`${app}/trades/${encodeURIComponent(stage.tradeRef)}`, lang)} label={x.done.key} serial={stage.tradeRef} />;
  } else if (stage.kind === 'rejected') {
    slip = <Told key="rejected" title={x.refused[0]} body={x.refused[1]} href={speaking(`${app}/exchange`, lang)} label={x.again} serial={quote.ref} />;
  } else if (!open) {
    const [title, body] = over ? x.over : quote.status === 'ACCEPTED' ? x.taken : x.closed;
    const taken = quote.status === 'ACCEPTED';
    slip = <Told key="over" title={title} body={say(body, { time: until })} href={speaking(`${app}${taken ? '/history' : '/exchange'}`, lang)} label={taken ? x.mine : x.again} serial={quote.ref} />;
  } else if (stage.kind === 'aside') {
    // D-15 / SECURITY §2.3: "Not now" is a local dismissal and nothing else. The price stays SENT until it is formally
    // turned down with a code, cancelled by the desk, superseded or simply runs out. Saying so is the point: a client who
    // thinks they have declined, and has not, is a client the desk will chase.
    slip = (
      <Slip key="aside" data-feed="" aria-labelledby="slip-title">
        <div className={w.head}>
          <h1 id="slip-title" className={w.title}>
            {x.aside.title}
          </h1>
          <Serial of={quote.ref} />
        </div>
        <p className={a.say}>{say(x.aside.body, { time: until })}</p>
        <div className={a.go}>
          <Key onClick={reload}>{x.aside.back}</Key>
        </div>
        <p className={a.foot}>
          <button type="button" className={w.text} onClick={() => setStage({ kind: 'code', intent: 'reject' })}>
            {x.aside.no}
          </button>
        </p>
      </Slip>
    );
  } else if (stage.kind === 'code') {
    slip = <CodeSlip key={stage.intent} view={view} token={token} intent={stage.intent} side={side} usdt={usdt} words={x} onBack={reload} onDone={setStage} />;
  } else {
    slip = (
      <Slip key="price" tone="hatch" aria-labelledby="slip-title">
        <div className={w.head}>
          <h1 id="slip-title" className={w.title}>
            {price.title}
          </h1>
          <Serial of={quote.ref} />
        </div>
        <Rupees value={legAmount(quote.inr.amount, 'INR')} />
        <p className={w.words}>{rupeesInWords(Money.parse(quote.inr.amount, 'INR'), lang === 'hi' ? 'hi' : 'en')}</p>
        <p className={a.sub}>{say(price.get[side], { to: quote.destination, usdt })}</p>
        <div className={a.go}>{view.recipients.length > 0 ? <Key onClick={() => setStage({ kind: 'code', intent: 'accept' })}>{say(price.go[side], { usdt })}</Key> : <p className={a.trouble}>{x.nobody}</p>}</div>
        <dl className={w.fields}>
          <div className={w.field}>
            <dt>{price.rate}</dt>
            <dd className={w.num}>₹{formatRate(Rate.parse(quote.clientRate, 'CLIENT')).replace('₹', '')}</dd>
          </div>
          {quote.expiresAt ? (
            <div className={w.field}>
              <dt>{price.until}</dt>
              <dd className={w.num}>{until}</dd>
            </div>
          ) : null}
          <div className={w.field}>
            <dt>{x.link}</dt>
            <dd className={w.num}>{quote.ref}</dd>
          </div>
        </dl>
        <div className={w.hatch}>
          <b>{x.only[0]}</b>
          {x.only[1]}
        </div>
      </Slip>
    );
  }

  return (
    <Board
      picture={<Shopfront face={stage.kind === 'accepted' ? 'love' : 'smile'} words={open && left !== null ? visorTime(left) : null} inKit={inKit} down={open || settled ? DOWN.open : DOWN.closed} />}
      left={<Steps title={how.title} lines={how[side].map(([line, note]) => [line, say(note, { who: how.other[side] })] as const)} />}
      right={<BhaiWord led={says[0]} line={say(says[1], { time: until })} lang={lang} />}
    >
      {slip}
      {stage.kind === 'price' && open && view.recipients.length > 0 ? (
        <Keys>
          {/* Local only. Telling the desk is a separate, deliberate act that needs a code (D-15). */}
          <Key tone="paper" size="md" onClick={() => setStage({ kind: 'aside' })}>
            {x.later}
          </Key>
        </Keys>
      ) : null}
    </Board>
  );
}

/** A slip that has only news on it, and the one way on. */
function Told({ title, body, href, label, serial }: { title: string; body: string; href: string; label: string; serial: string }) {
  return (
    <Slip data-feed="" aria-labelledby="slip-title">
      <div className={w.head}>
        <h1 id="slip-title" className={w.title}>
          {title}
        </h1>
        <Serial of={serial} />
      </div>
      <p className={a.say} role="status">
        {body}
      </p>
      <div className={a.go}>
        <a className={w.key} href={href}>
          {label}
        </a>
      </div>
    </Slip>
  );
}

/** A code that did not work, for whatever reason: the server gives them all one sentence, and so does the slip. */
const CODE_FAILED: ReadonlySet<string> = new Set(['OTP_INVALID', 'OTP_EXPIRED', 'OTP_ATTEMPTS_EXCEEDED']);

/** Whoever may say yes, the code sent to them, and the key that says it. */
function CodeSlip({ view, token, intent, side, usdt, words, onBack, onDone }: { view: QuoteLinkView; token: string; intent: 'accept' | 'reject'; side: 'sell' | 'buy'; usdt: string; words: LinkWords['quote']; onBack: () => void; onDone: (stage: Stage) => void }) {
  const x = words.who;
  const note = useId();
  const boxes = useRef<HTMLInputElement>(null);
  const [to, setTo] = useState(view.recipients[0]?.clientUserId ?? '');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState<number | null>(null);
  const [busy, setBusy] = useState<'send' | 'say' | null>(null);
  const address = view.recipients.find((r) => r.clientUserId === to)?.destination ?? '';
  useEffect(() => {
    if (challengeId) boxes.current?.focus();
  }, [challengeId]);

  const send = () => {
    setError(null);
    setBusy('send');
    void requestLinkOtpAction({ token, clientUserId: to })
      .then((out) => {
        if (!out.ok) return setError(out.message);
        setChallengeId(out.result.challengeId);
        setCode('');
        setTries(null);
      })
      .catch(() => setError(words.unsent))
      .finally(() => setBusy(null));
  };
  const answer = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !challengeId || code.length !== CODE_LENGTH) return;
    setError(null);
    setBusy('say');
    const input = { token, challengeId, code };
    const key = newIntentKey();
    void (intent === 'accept' ? acceptViaLinkAction(input, key) : rejectViaLinkAction(input, key))
      .then((out) => {
        if (out.ok) return onDone('tradeRef' in out.result ? { kind: 'accepted', tradeRef: out.result.tradeRef } : { kind: 'rejected' });
        setError(CODE_FAILED.has(out.code) ? x.wrong : out.message);
        // The server says how many tries are left; the slip repeats that and never guesses it.
        const left = out.details?.attemptsRemaining;
        setTries(typeof left === 'number' ? left : null);
        boxes.current?.select();
      })
      .catch(() => setError(words.unsaid))
      .finally(() => setBusy(null));
  };

  return (
    <Slip data-feed="" aria-labelledby="slip-title">
      <form className={a.form} noValidate onSubmit={answer}>
        <div>
          <h1 id="slip-title" className={w.title}>
            {x.title}
          </h1>
          <p className={`${w.words} ${a.lede}`}>
            {challengeId ? (
              <>
                {x.sent} <b className={a.address}>{address}</b>
              </>
            ) : (
              x.body
            )}
          </p>
        </div>
        {challengeId ? (
          <>
            <div className={a.code}>
              <CodeField label={x.code} value={code} onChange={setCode} invalid={error !== null && tries !== null} describedBy={note} inputRef={boxes} />
              <div id={note}>{error ? <Trouble>{tries === null ? error : `${error} ${tries === 1 ? x.leftOne : say(x.left, { n: tries })}`}</Trouble> : null}</div>
            </div>
            <Key type="submit" tone={intent === 'accept' ? undefined : 'black'} busy={busy === 'say'} disabled={busy !== null || code.length !== CODE_LENGTH}>
              {intent === 'accept' ? say(x.yes[side], { usdt }) : x.no}
            </Key>
          </>
        ) : (
          <>
            <Options legend={x.pick} value={to} options={view.recipients.map((r) => ({ value: r.clientUserId, label: r.destination }))} onChange={setTo} />
            {error ? <Trouble>{error}</Trouble> : null}
            <Key onClick={send} busy={busy === 'send'} disabled={busy !== null || to === ''}>
              {x.send}
            </Key>
          </>
        )}
        <div className={a.ways}>
          {challengeId ? (
            <button type="button" className={w.text} disabled={busy !== null} onClick={send}>
              {x.again}
            </button>
          ) : null}
          <button type="button" className={w.text} disabled={busy !== null} onClick={onBack}>
            {x.back}
          </button>
        </div>
      </form>
    </Slip>
  );
}
