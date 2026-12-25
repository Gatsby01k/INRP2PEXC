'use client';

import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deskNameOnSign } from '../../components/desk-name.ts';
import { AddressLine, AskedLines } from '../../components/door/AskedLines.tsx';
import { CodeField } from '../../components/door/CodeField.tsx';
import { DOWN, Shopfront } from '../../components/door/Shopfront.tsx';
import { Elsewhere, Steps, Ticks } from '../../components/door/Side.tsx';
import { Trouble } from '../../components/door/Trouble.tsx';
import a from '../../components/door/ask.module.css';
import { Slip } from '../../components/window/Slip.tsx';
import w from '../../components/window/window.module.css';
import type { EntranceWords } from '../../content/window/entrance.ts';
import { say } from '../../i18n/lang.ts';
import { startClientAccessAction, startTraderAccessAction } from '../../server/actions/trader-access.ts';
import type { AskedSlip } from '../../server/asked.ts';
import { Board } from '../(client)/_window/Board.tsx';
import { Key } from '../(client)/_window/Key.tsx';
import { useWindow } from '../../components/window/words.tsx';
import { Field } from '../(client)/_workspace/Field.tsx';
import { CODE_LENGTH, CODE_MINUTES, RESEND_AFTER_SECONDS, clock, looksLikeEmail, maskEmail } from './access.ts';

type Stage = 'EMAIL' | 'CODE' | 'IN';
type Busy = 'send' | 'resend' | 'verify' | 'telegram' | null;

/**
 * Log In with Telegram, when the server has it set up (ADR 0026): `first` when it stands before the email, `before` when
 * this device came in with it last; `error` when Telegram sent the person back here without a session.
 */
export interface TelegramOffer {
  readonly first: boolean;
  readonly before: boolean;
  readonly error?: string;
}

/** The address somebody picked for their exchange on the trader page (ADR 0052): on which host, and the name itself. */
export interface DeskAddress {
  readonly host: string;
  readonly name: string;
}

/** The address this device last signed in with, offered again so a returning person only presses the key. */
const REMEMBERED_EMAIL = 'inrp2p.sign-in.email';

function rememberedEmail(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_EMAIL) ?? '';
  } catch {
    return '';
  }
}

function rememberEmail(email: string): void {
  try {
    window.localStorage.setItem(REMEMBERED_EMAIL, email);
  } catch {
    // Private mode or storage blocked: the person types it next time.
  }
}

/** What Telegram's answer means to the person, in words. Anything not named here is "didn't finish". */
function telegramSays(error: string, says: EntranceWords['says']): string {
  if (error === 'signup_disabled' || error === 'account_not_linked' || error === 'unable_to_create_user') return says.telegramAccount;
  return error === 'access_denied' ? says.telegramCancelled : says.telegramFailed;
}

/** Something the visitor has to act on. `field` when it is about what they typed, so the field shows it too. */
interface Problem {
  readonly message: string;
  readonly field: boolean;
}

/** POSTs to one of Better Auth's own endpoints on this host. A network failure is `null`, never a throw. */
async function post(path: string, body: unknown): Promise<Response | null> {
  try {
    return await fetch(`/api/auth${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return null;
  }
}

/** Telegram's own disc and paper plane. */
function TelegramSign() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" focusable="false">
      <circle cx="13" cy="13" r="13" fill="#2aa5e0" />
      <path fill="#fff" d="M19.1 7.4 5.7 12.6c-.7.3-.7 1.2 0 1.4l3.3 1 1.3 4c.2.6.9.7 1.3.3l1.9-1.8 3.3 2.4c.5.4 1.2.1 1.4-.5l2.3-11c.1-.8-.6-1.3-1.4-1Zm-2.9 2.9-5.3 4.9-.2 2.2-.9-2.8 6-4.7c.3-.2.6.2.4.4Z" />
    </svg>
  );
}

/**
 * The slip at the entrance: client sign-in (SECURITY §2.2), and since D-17 (2026-10-10) the way a new client opens
 * their own account — the same email and the same code.
 *
 * Before the first code it asks the server to make sure the address has a sign-in identity (never more than that —
 * see `startClientAccessAction`); both code steps are Better Auth's own endpoints — `email-otp/send-verification-otp`,
 * then `sign-in/email-otp` — and nothing here decides anything about access. Someone new lands on `/open-account`,
 * where the account is opened; a client lands in the Exchange. The code is asked for after any accepted request,
 * whether or not the address is known, and a refused code says the same thing whatever was wrong with it, so the slip
 * never tells a stranger which addresses are real. Expiry, attempts and rate limits are the server's; the slip only
 * reports a refusal, and paces its own "send it again" inside the server's allowance.
 *
 * `TRADER` is the same slip at a trader's window: before the first code is sent it asks for the identity in the same
 * way (`startTraderAccessAction`), and once the code is taken — or Telegram has said yes — it opens Traders, where the
 * application starts. `open` is whether the programme asks for no Security Reserve to start (ADR 0040).
 *
 * What somebody wrote on the site before they came here is on the slip (D-52): `asked`, a client's deal, with what holds
 * at this window and how little is left before the price beside it; `address`, the one a trader picked for their exchange,
 * which is painted on the shutter as well.
 */
export function EntranceSlip({ mode, next, telegram = null, asked = null, address: desk = null, open = false, words: x }: { mode: 'SIGN_IN' | 'TRADER'; next?: string; telegram?: TelegramOffer | null; asked?: AskedSlip | null; address?: DeskAddress | null; open?: boolean; words: EntranceWords }) {
  const trader = mode === 'TRADER';
  const { inKit } = useWindow();
  const offerTelegram = telegram !== null;
  const telegramFirst = offerTelegram && telegram.first;
  const cameByTelegram = offerTelegram && telegram.before;
  const router = useRouter();
  const ids = { title: useId(), note: useId(), code: useId(), telegram: useId() };
  const [stage, setStage] = useState<Stage>('EMAIL');
  const [email, setEmail] = useState('');
  const [writing, setWriting] = useState(false);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [telegramProblem, setTelegramProblem] = useState<string | null>(telegram?.error ? telegramSays(telegram.error, x.says) : null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  // Guards that must hold within one event, before React has rendered the state that says so.
  const inFlight = useRef(false);
  const tried = useRef('');
  const address = email.trim();

  // The clock runs only while the code is asked for, and stops once another may be sent.
  useEffect(() => {
    if (stage !== 'CODE') return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= resendAt) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(timer);
  }, [stage, resendAt]);
  const waitSeconds = (resendAt - now) / 1000;

  // Focus follows the question: the field the visitor needs next. On arrival, everywhere but a touch screen — a phone's
  // keyboard should open when the visitor taps, not cover the slip before they have read it.
  const focused = useRef<Stage | null>(null);
  useEffect(() => {
    const arriving = focused.current === null || focused.current === stage;
    focused.current = stage;
    if (!arriving) {
      (stage === 'EMAIL' ? emailInput : codeInput).current?.focus();
      return;
    }
    // The address this device signed in with last is offered again. Where Telegram stands first the email waits to be tapped.
    const known = rememberedEmail();
    if (known) setEmail((typed) => typed || known);
    if (!telegramFirst && !window.matchMedia('(pointer: coarse)').matches) emailInput.current?.focus();
  }, [stage, telegramFirst]);

  const sendCode = async (which: 'send' | 'resend') => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(which);
    setNotice(null);
    setProblem(null);
    if (which === 'send') {
      const started = await (trader ? startTraderAccessAction : startClientAccessAction)({ email: address }).catch(() => null);
      if (!started?.ok) {
        inFlight.current = false;
        setBusy(null);
        setProblem(started?.code === 'INVALID_EMAIL' ? { message: x.says.email, field: true } : { message: started?.code === 'RATE_LIMITED' ? x.says.tooMany : x.says.unsent, field: false });
        return;
      }
    }
    const res = await post('/email-otp/send-verification-otp', { email: address, type: 'sign-in' });
    inFlight.current = false;
    setBusy(null);
    if (!res?.ok) {
      setProblem({ message: res?.status === 429 ? x.says.tooMany : x.says.unsent, field: false });
      return;
    }
    // A new code replaces the last one on the server, so whatever was typed for it is cleared too.
    setResendAt(Date.now() + RESEND_AFTER_SECONDS * 1000);
    setCode('');
    tried.current = '';
    if (which === 'send') {
      setStage('CODE');
    } else {
      setNotice(x.says.resent);
      codeInput.current?.focus();
    }
  };

  const verify = async (otp: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    tried.current = otp;
    setBusy('verify');
    setProblem(null);
    setNotice(null);
    const res = await post('/sign-in/email-otp', { email: address, otp });
    if (res?.ok) {
      rememberEmail(address);
      // The shutter goes up while the page behind it comes; the slip stays as it is until then. The server routes by what
      // the account is: a client with the Exchange lands there, someone new on opening their account, a trader in Traders.
      setStage('IN');
      router.push(next ?? (trader ? '/traders' : '/exchange'));
      router.refresh();
      return;
    }
    inFlight.current = false;
    setBusy(null);
    setProblem(res === null ? { message: x.says.unchecked, field: false } : res.status === 429 ? { message: x.says.tooMany, field: false } : { message: x.says.refused, field: true });
    // Selected, so the next digit typed starts the code again rather than joining the refused one.
    codeInput.current?.select();
  };

  // Telegram's own sign-in: Better Auth makes the request (its state and PKCE), Telegram asks the person to confirm, and
  // the callback lands them where they were going — or back here with what went wrong. The slip stays busy meanwhile.
  const startTelegram = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy('telegram');
    setTelegramProblem(null);
    const back = trader ? '/become-a-trader' : `/sign-in${next ? `?${new URLSearchParams({ next }).toString()}` : ''}`;
    // `requestSignUp`: a Telegram nobody holds yet opens a new account (ADR 0026); one already linked signs in to its own.
    const res = await post('/sign-in/social', { provider: 'telegram', callbackURL: next ?? (trader ? '/traders' : '/exchange'), errorCallbackURL: back, disableRedirect: true, requestSignUp: true });
    const json = (await res?.json().catch(() => null)) as { url?: unknown } | null;
    if (res?.ok && typeof json?.url === 'string') {
      window.location.assign(json.url);
      return;
    }
    inFlight.current = false;
    setBusy(null);
    setTelegramProblem(res?.status === 429 ? x.says.tooMany : x.says.telegramSilent);
  };

  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!looksLikeEmail(address)) {
      setProblem({ message: x.says.email, field: true });
      emailInput.current?.focus();
      return;
    }
    void sendCode('send');
  };

  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    if (busy || stage !== 'CODE' || code.length !== CODE_LENGTH) return;
    void verify(code);
  };

  const changeCode = (digits: string) => {
    setCode(digits);
    setNotice(null);
    if (problem?.field) setProblem(null);
    // A complete code is checked at once — typed, pasted or offered by the keyboard — and only once as it stands.
    if (digits.length === CODE_LENGTH && digits !== tried.current) void verify(digits);
  };

  const changeEmail = () => {
    setStage('EMAIL');
    setCode('');
    tried.current = '';
    setProblem(null);
    setNotice(null);
  };

  const telegramKey = offerTelegram ? (
    <div className={a.telegram}>
      <Key tone={telegramFirst ? 'black' : 'paper'} busy={busy === 'telegram'} disabled={busy !== null} aria-describedby={telegramProblem || cameByTelegram ? ids.telegram : undefined} onClick={() => void startTelegram()}>
        {busy === 'telegram' ? null : <TelegramSign />}
        {x.telegramKey}
      </Key>
      {telegramProblem ? (
        <Trouble id={ids.telegram}>{telegramProblem}</Trouble>
      ) : cameByTelegram ? (
        <p id={ids.telegram} className={a.note}>
          {x.telegramLast}
        </p>
      ) : null}
    </div>
  ) : null;

  const at = asked ? { title: asked.words.title, lede: offerTelegram ? asked.words.ledeTelegram : asked.words.lede } : trader ? (offerTelegram ? x.traderTelegram : x.trader) : offerTelegram ? x.telegram : x.client;
  // Bhai reads what is written, waits with whoever waits, and is glad when they are in. The slip says all of it in words.
  const troubled = problem !== null || telegramProblem !== null;
  const visor = stage === 'IN' ? null : busy ? '...' : troubled ? '?' : null;
  const face = stage === 'IN' ? 'love' : stage === 'CODE' || (writing && address !== '') ? 'down' : 'smile';
  const down = stage === 'IN' ? DOWN.open : stage === 'CODE' ? DOWN.lifted : DOWN.half;
  const other = trader ? x.toClient : x.toTrader;
  const here = <Ticks title={x.here.title} lines={x.here.lines} />;
  const steps = [offerTelegram ? x.next.either : x.next.code, x.next.apply, ...(open ? x.next.open : x.next.reserve)];

  return (
    <Board
      picture={trader ? <Shopfront frame="blue" vacant paint={desk ? deskNameOnSign(desk.name) : x.yourName} down={stage === 'EMAIL' ? DOWN.name : down} /> : <Shopfront face={face} words={visor} inKit={inKit} down={down} />}
      left={asked ? <Steps title={asked.words.next.title} lines={asked.words.next[asked.side]} /> : trader ? <Steps title={x.next.title} lines={steps} /> : here}
      right={asked ? here : <Elsewhere title={other.title} body={other.body} href={trader ? '/sign-in' : '/become-a-trader'} label={other.key} />}
    >
      {stage === 'EMAIL' ? (
        <Slip key="email" aria-labelledby={ids.title}>
          <form className={a.form} noValidate onSubmit={submitEmail}>
            <div>
              <h1 id={ids.title} className={w.title}>
                {at.title}
              </h1>
              {asked ? <AskedLines lines={asked.lines} /> : desk ? <AddressLine label={x.address} {...desk} /> : null}
              <p className={`${w.words} ${a.lede}`}>{at.lede}</p>
            </div>
            {telegramFirst ? (
              <>
                {telegramKey}
                <Or>{x.orEmail}</Or>
              </>
            ) : null}
            <Field
              ref={emailInput}
              label={x.email}
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="you@example.com"
              value={email}
              error={problem?.field ? problem.message : null}
              onFocus={() => setWriting(true)}
              onBlur={() => setWriting(false)}
              onChange={(event) => {
                setEmail(event.target.value);
                if (problem) setProblem(null);
              }}
            />
            {problem && !problem.field ? <Trouble>{problem.message}</Trouble> : null}
            <Key type="submit" tone={telegramFirst ? 'paper' : undefined} busy={busy === 'send'} disabled={address === '' || busy !== null}>
              {x.go}
            </Key>
            {offerTelegram && !telegramFirst ? (
              <>
                <Or>{x.or}</Or>
                {telegramKey}
              </>
            ) : null}
          </form>
        </Slip>
      ) : (
        <Slip key="code" data-feed="" tone="hatch" aria-labelledby={ids.title}>
          <form className={a.form} noValidate onSubmit={submitCode}>
            <div>
              <h1 id={ids.title} className={w.title}>
                {x.check}
              </h1>
              <p className={`${w.words} ${a.lede}`}>
                {x.sent} <b className={a.address}>{maskEmail(address)}</b>
              </p>
            </div>
            <div className={a.code}>
              <CodeField label={x.code} value={code} onChange={changeCode} invalid={Boolean(problem?.field)} describedBy={ids.note} inputRef={codeInput} />
              <div id={ids.note}>{problem ? <Trouble>{problem.message}</Trouble> : <p className={a.note}>{notice ?? say(x.good, { minutes: CODE_MINUTES })}</p>}</div>
            </div>
            <Key type="submit" busy={busy === 'verify' || stage === 'IN'} disabled={code.length !== CODE_LENGTH || busy !== null}>
              {x.enter}
            </Key>
            <div className={a.ways}>
              {waitSeconds > 0 ? (
                <span className={a.wait}>{say(x.wait, { time: clock(waitSeconds) })}</span>
              ) : (
                <button type="button" className={w.text} disabled={busy !== null} onClick={() => void sendCode('resend')}>
                  {x.again}
                </button>
              )}
              <button type="button" className={w.text} disabled={busy === 'verify'} onClick={changeEmail}>
                {x.another}
              </button>
            </div>
          </form>
          <div className={w.hatch}>
            <b>{x.secret[0]}</b>
            {x.secret[1]}
          </div>
        </Slip>
      )}

      {/* What is happening while a key is busy, and what just happened, for anyone who cannot see it. */}
      <p className="ix-visually-hidden" aria-live="polite">
        {stage === 'IN' ? x.busy.open : busy ? `${x.busy[busy === 'resend' ? 'send' : busy]}…` : (notice ?? '')}
      </p>
    </Board>
  );
}

/** Between two ways in: the word, on the perforation. */
function Or({ children }: { children: ReactNode }) {
  return <p className={a.or}>{children}</p>;
}
