'use client';

import { type ReactNode, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TelegramLinkView, TelegramView } from '@inrp2p/clients';
import type { ClientPerson } from '@inrp2p/portal';
import { Pile, Ticks } from '../../../components/door/Side.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { useCommand } from '../../../components/useCommand.tsx';
import { Slip, Tick } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { AccountWords } from '../../../content/window/account.ts';
import { say } from '../../../i18n/lang.ts';
import { setCanAcceptQuotesAction } from '../../../server/actions/client.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board } from '../_window/Board.tsx';
import { Key } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { AddEmail } from '../_workspace/AddEmail.tsx';
import { Switch } from '../_workspace/Field.tsx';
import { PushConnect } from '../_workspace/PushConnect.tsx';
import { SecureAccount } from '../_workspace/SecureAccount.tsx';
import { Sheet } from '../_workspace/Sheet.tsx';
import { TelegramCard } from '../_workspace/TelegramCard.tsx';
import { TelegramConnect } from '../_workspace/TelegramConnect.tsx';
import ws from '../_workspace/workspace.module.css';
import a from './account.module.css';

/**
 * The person's Telegram on this page: the full slip when Log In with Telegram is set up (sign-in, codes, alerts —
 * ADR 0026), the alerts slip alone when only the bot is, nothing when neither is.
 */
export type AccountTelegram =
  | { readonly mode: 'LOGIN'; readonly view: TelegramView; readonly outcome?: { readonly state: 'linked' | 'failed'; readonly error: string | null } }
  | { readonly mode: 'ALERTS'; readonly view: TelegramLinkView }
  | null;

/**
 * The signed-in person, as the clerk's own card of them: whose account it is, each way he knows them by, and — for an
 * administrator of an account with the Exchange — the people on it and which of them may commit to a price. Removing or
 * replacing an authenticator is the desk's to do after confirming who is asking, so it is offered nowhere here.
 */
export function AccountScreen({
  name,
  label,
  email,
  role,
  canAccept,
  hasAuthenticator,
  signInMethod,
  people,
  isAdmin,
  telegram,
  pushKey = null,
  words: x,
}: {
  /** ADR 0033: the deployment's Web Push key — this browser can be told too. */
  pushKey?: string | null;
  name: string;
  /** How they are shown: their email, or their Telegram when they signed up with it and added no email. */
  label: string;
  /** Their email; null when Telegram opened the account and they have not added one (ADR 0026). */
  email: string | null;
  /** Null for someone with no client yet. */
  role: ClientPerson['role'] | null;
  /** Null without the Exchange: there are no quotes to accept. */
  canAccept: boolean | null;
  hasAuthenticator: boolean;
  signInMethod: 'EMAIL' | 'TELEGRAM';
  people: readonly ClientPerson[];
  isAdmin: boolean;
  telegram: AccountTelegram;
  words: AccountWords;
}) {
  const { inKit } = useWindow();
  const router = useRouter();
  const [securing, setSecuring] = useState(false);
  const [addingEmail, setAddingEmail] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const cmd = useCommand();
  // Whether this person's Telegram takes this account's alerts: then this device's notifications stand behind it
  // (ADR 0042 §2.7: one event, one channel).
  const telegramAlerts = telegram !== null && (telegram.mode === 'LOGIN' ? telegram.view.alerts?.status : telegram.view.status) === 'ACTIVE';
  const login = telegram?.mode === 'LOGIN' ? telegram.view.login : null;
  const ways = [email !== null, login !== null, hasAuthenticator].filter(Boolean).length;
  const says = email === null ? x.says.noEmail : ways > 1 ? x.says.both : telegram?.mode === 'LOGIN' ? x.says.one : x.says.oneApp;

  const signOut = async () => {
    setLeaving(true);
    try {
      await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    } finally {
      router.push('/sign-in');
      router.refresh();
    }
  };

  return (
    <Board
      picture={<Window face={ways > 1 ? 'smile' : 'down'} inKit={inKit} />}
      left={
        <Pile>
          {telegram?.mode === 'LOGIN' ? (
            <TelegramCard view={telegram.view} returnTo="/account" outcome={telegram.outcome} onlyWayIn={email === null} />
          ) : telegram?.mode === 'ALERTS' ? (
            <TelegramConnect view={telegram.view} botConfigured />
          ) : null}
          <PushConnect publicKey={pushKey} telegramAlerts={telegramAlerts} />
          <Ticks title={x.guard.title} lines={x.guard.lines} />
        </Pile>
      }
      right={<BhaiSlip says={says} />}
    >
      <Slip>
        <div className={w.head}>
          <p className={w.title} aria-hidden="true">
            {x.title}
          </p>
          <button type="button" className={`${w.text} ${a.leave}`} onClick={() => void signOut()} disabled={leaving}>
            {leaving ? x.leaving : x.leave}
          </button>
        </div>
        <p className={a.name}>{name}</p>
        <p className={a.who}>
          {label}
          {role ? <span>{x.roles[role]}</span> : null}
        </p>

        <section className={a.ways} aria-labelledby="ways-title" id="sign-in">
          <h2 id="ways-title">{x.me}</h2>
          <ul>
            {email ? (
              <Way box={x.box} title={x.email.title} here={signInMethod === 'EMAIL' ? x.here : null} known>
                {say(x.email.body, { email })}
              </Way>
            ) : (
              <Way
                box={x.box}
                id="email"
                title={x.noEmail.title}
                action={
                  <Key tone="black" size="sm" onClick={() => setAddingEmail(true)}>
                    {x.noEmail.key}
                  </Key>
                }
              >
                {x.noEmail.body}
              </Way>
            )}
            {login ? (
              <Way box={x.box} title="Telegram" here={signInMethod === 'TELEGRAM' ? x.here : null} known>
                {login.username ? say(x.telegram.named, { who: `@${login.username}` }) : x.telegram.nameless}
              </Way>
            ) : null}
            <Way
              box={x.box}
              title={x.app.title}
              known={hasAuthenticator}
              action={
                hasAuthenticator ? null : (
                  <Key tone="paper" size="sm" onClick={() => setSecuring(true)}>
                    {x.app.key}
                  </Key>
                )
              }
            >
              {hasAuthenticator ? x.app.on : x.app.off}
            </Way>
          </ul>
          <p className={a.small}>{x.stays}</p>
        </section>

        {canAccept === null ? null : isAdmin ? (
          <section className={`${w.part} ${a.accept}`} aria-labelledby="accept-title">
            <h2 id="accept-title">{x.accept.title}</h2>
            <p>{say(x.accept.body, { name })}</p>
            <ul>
              {people.map((p) => (
                <li key={p.clientUserId} data-off={p.status !== 'ACTIVE' || undefined}>
                  <span>
                    <b>{p.name}</b>
                    {[p.email, x.roles[p.role], ...(p.authenticator ? [x.accept.app] : []), ...(p.status === 'ACTIVE' ? [] : [x.accept.off])].join(' · ')}
                  </span>
                  <Switch
                    checked={p.canAcceptQuotes}
                    label={say(x.accept.label, { name: p.name })}
                    disabled={cmd.busy || p.status !== 'ACTIVE'}
                    onChange={(next) =>
                      void cmd.run(`${next ? 'Allow' : 'Stop'} ${p.name} accepting prices`, (key) => setCanAcceptQuotesAction({ clientUserId: p.clientUserId, canAcceptQuotes: next }, key))
                    }
                  />
                </li>
              ))}
            </ul>
            {cmd.error ? <Trouble>{cmd.error}</Trouble> : null}
          </section>
        ) : (
          <p className={`${w.part} ${a.may}`}>
            <b>{x.prices.title}</b>
            {canAccept ? x.prices.yes : x.prices.no}
          </p>
        )}
      </Slip>

      {cmd.dialog}
      <Sheet open={securing} onClose={() => setSecuring(false)} eyebrow={x.sheet.over} title={x.sheet.app}>
        <SecureAccount
          email={label}
          onDone={() => {
            setSecuring(false);
            router.refresh();
          }}
        />
      </Sheet>
      <Sheet open={addingEmail} onClose={() => setAddingEmail(false)} eyebrow={x.sheet.over} title={x.sheet.email[0]} description={x.sheet.email[1]}>
        <AddEmail
          intro={false}
          onDone={() => {
            setAddingEmail(false);
            router.refresh();
          }}
        />
      </Sheet>
    </Board>
  );
}

/** One way he knows them by: the clerk's tick beside it, or the box still empty. */
function Way({ box, id, title, here = null, known = false, action = null, children }: { box: AccountWords['box']; id?: string; title: string; here?: string | null; known?: boolean; action?: ReactNode; children: string }) {
  return (
    <li id={id}>
      <span className={a.box} data-known={known || undefined} role="img" aria-label={known ? box.ready : box.empty}>
        {known ? <Tick /> : null}
      </span>
      <div>
        <b>
          {title}
          {here ? (
            <span className={ws.pill} data-tone="done">
              {here}
            </span>
          ) : null}
        </b>
        {children}
      </div>
      {action}
    </li>
  );
}
