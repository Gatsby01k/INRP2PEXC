'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { MyInviteRow } from '@inrp2p/clients';
import { AskedLines } from '../../../components/door/AskedLines.tsx';
import { Elsewhere, Pile, Steps } from '../../../components/door/Side.tsx';
import { Trouble } from '../../../components/door/Trouble.tsx';
import a from '../../../components/door/ask.module.css';
import { useCommand } from '../../../components/useCommand.tsx';
import { Slip } from '../../../components/window/Slip.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { OpenWords } from '../../../content/window/open-account.ts';
import { say } from '../../../i18n/lang.ts';
import { openAccountAction } from '../../../server/actions/open-account.ts';
import type { AskedSlip } from '../../../server/asked.ts';
import { sentence } from '../traders/_ui/format.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board } from '../_window/Board.tsx';
import { Key } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { Field, Segmented } from '../_workspace/Field.tsx';
import { KnownAccount } from '../_workspace/KnownAccount.tsx';
import { Invitation } from './Invitation.tsx';

type Whose = 'INDIVIDUAL' | 'COMPANY';

/**
 * The account a new client opens for themselves (D-17): whether it is a person or a company, and its name. The server
 * makes the signed-in person its administrator, able to accept quotes. The two things a client needs before a first
 * trade — a second way to confirm (Telegram or an authenticator, ADR 0026), then somewhere to be paid — follow on the
 * Exchange, where its slip asks for them one at a time.
 *
 * Whoever came with a deal they wrote on the site (`asked`, D-52) sees it here, with what is left before its price, and
 * no other window beside it; in the hand the key stands where the sections would (`shell.module.css`).
 *
 * Somebody Telegram brought has no email here yet (`hasEmail`): their first step names it, and `KnownAccount` asks
 * whether an email opened them an account before.
 */
export function OpenAccount({ email, hasEmail, invites = [], next, asked = null, words: x }: { email: string; hasEmail: boolean; invites?: readonly MyInviteRow[]; next?: string; asked?: AskedSlip | null; words: OpenWords }) {
  const { inKit } = useWindow();
  const router = useRouter();
  const open = useCommand();
  const title = useId();
  const [name, setName] = useState('');
  // Most people come for themselves: a company says so in one tap.
  const [whose, setWhose] = useState<Whose>('INDIVIDUAL');
  const [label, like] = x.name[whose];
  const submit = async () => {
    const out = await open.run('Open your account', (key) => openAccountAction({ name: name.trim(), entityType: whose }, key));
    if (out.ok) router.push(next ?? '/exchange');
  };

  return (
    <Board
      picture={<Window inKit={inKit} />}
      left={<Steps title={x.next.title} lines={asked ? asked.words.next[asked.side].slice(1) : hasEmail ? x.next.lines : [x.next.email, ...x.next.lines.slice(1)]} />}
      right={
        <Pile>
          <BhaiSlip says={x.says} />
          {asked ? null : <Elsewhere title={x.trader.title} body={x.trader.body} href="/traders" label={x.trader.key} />}
        </Pile>
      }
    >
      <Slip>
        {invites.map((i) => (
          <Invitation key={i.inviteId} invite={i} words={x.invited} />
        ))}
        {invites.length > 0 ? <p className={a.or}>{x.invited.or}</p> : null}
        <form
          className={a.form}
          aria-labelledby={title}
          {...(asked ? { 'data-on-the-way': '' } : {})}
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() !== '') void submit();
          }}
        >
          <div>
            <p id={title} className={w.title}>
              {x.title}
            </p>
            {asked ? <AskedLines lines={asked.lines} /> : <p className={a.sub}>{x.lede}</p>}
          </div>
          <Segmented<Whose>
            legend={x.whose}
            value={whose}
            onChange={setWhose}
            options={(['INDIVIDUAL', 'COMPANY'] as const).map((value) => ({ value, label: x.kinds[value][0], detail: x.kinds[value][1] }))}
          />
          <Field
            label={label}
            autoComplete={whose === 'COMPANY' ? 'organization' : 'name'}
            maxLength={120}
            value={name}
            placeholder={like}
            hint={say(x.you, { email })}
            onChange={(e) => setName(e.target.value)}
            data-autofocus=""
          />
          <Key type="submit" tone={invites.length > 0 ? 'black' : undefined} disabled={name.trim() === ''} busy={open.busy} busyLabel={x.busy} data-robot-target="cta">
            {x.key}
          </Key>
          {open.error ? <Trouble>{sentence(open.error)}</Trouble> : null}
        </form>
        {hasEmail ? null : (
          <div className={a.ways}>
            <KnownAccount eyebrow={x.title} words={x.known} {...(next ? { next } : {})} />
          </div>
        )}
        {open.dialog}
      </Slip>
    </Board>
  );
}
