'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { TeamInviteRow, TeamMemberRow } from '@inrp2p/clients';
import { Trouble } from '../../../../components/door/Trouble.tsx';
import { useCommand } from '../../../../components/useCommand.tsx';
import { Slip } from '../../../../components/window/Slip.tsx';
import { Window } from '../../../../components/window/Window.tsx';
import w from '../../../../components/window/window.module.css';
import { TEAM_WORDS, type TeamWords } from '../../../../content/window/team.ts';
import { dayMonth } from '../../../../i18n/clock.ts';
import { say } from '../../../../i18n/lang.ts';
import { inviteTeamMemberAction, removeTeamMemberAction, revokeTeamInviteAction, setTeamMemberRoleAction } from '../../../../server/actions/team.ts';
import { BhaiSlip } from '../../_window/BhaiSlip.tsx';
import { Board } from '../../_window/Board.tsx';
import { Key } from '../../_window/Key.tsx';
import { useLang, useWindow } from '../../../../components/window/words.tsx';
import { Field, Segmented } from '../../_workspace/Field.tsx';
import { Sheet } from '../../_workspace/Sheet.tsx';
import { SuccessMark } from '../../_workspace/SuccessMark.tsx';
import { sentence } from '../../desk/_ui/format.ts';
import shell from '../../shell.module.css';
import t from './team.module.css';

type Role = 'ADMIN' | 'OPERATOR';

interface Team {
  readonly members: readonly TeamMemberRow[];
  readonly invites: readonly TeamInviteRow[];
  readonly isAdmin: boolean;
  readonly clientName: string;
}

/** What went wrong with a change to the team; without a second way to confirm yet, where to set one up. */
function Refused({ error, words: x }: { error: string | null; words: TeamWords }) {
  if (!error) return null;
  if (!/authenticator first|enroll|connect telegram/i.test(error)) return <Trouble>{sentence(error)}</Trouble>;
  return (
    <Trouble>
      {x.factor.body} <Link href="/account#sign-in">{x.factor.key}</Link>
    </Trouble>
  );
}

function MemberMenu({ member, busy, words: x, onRole, onRemove }: { member: TeamMemberRow; busy: boolean; words: TeamWords; onRole: (role: Role) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const pick = (then: () => void) => () => {
    setOpen(false);
    then();
  };
  return (
    <div className={t.menu} ref={ref}>
      <button type="button" className={w.text} aria-haspopup="menu" aria-expanded={open} aria-label={say(x.changeOf, { email: member.email })} disabled={busy} onClick={() => setOpen(!open)}>
        {x.change}
      </button>
      {open ? (
        <div role="menu">
          {(['ADMIN', 'OPERATOR'] as const)
            .filter((role) => role !== member.role)
            .map((role) => (
              <button key={role} type="button" role="menuitem" onClick={pick(() => onRole(role))}>
                {x.make[role]}
              </button>
            ))}
          <button type="button" role="menuitem" data-danger="" onClick={pick(onRemove)}>
            {x.remove}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The people who can act for the account, and the invitations still waiting. An administrator invites by email, changes
 * a role and removes someone — each confirmed by a factor other than their sign-in (ADR 0026); nobody changes or removes
 * themselves.
 */
function People({ members, invites, isAdmin, clientName, titled = false }: Team & { /** The paper it is printed on has the page's name as its heading; on the desk the sign over it says the name. */ titled?: boolean }) {
  const lang = useLang();
  const x = TEAM_WORDS[lang];
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('OPERATOR');
  const [sent, setSent] = useState<string | null>(null);
  const [removing, setRemoving] = useState<TeamMemberRow | null>(null);
  const invite = useCommand();
  const change = useCommand();
  const active = members.filter((m) => m.status === 'ACTIVE');
  const past = members.filter((m) => m.status !== 'ACTIVE');
  const who = active.length === 1 ? say(x.one, { name: clientName }) : say(x.many, { count: active.length, name: clientName });
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  const send = () =>
    void invite.run(`Invite ${email.trim()}`, (key) => inviteTeamMemberAction({ email: email.trim(), role }, key)).then((out) => {
      if (out.ok) setSent(email.trim());
    });
  const remove = () => {
    const m = removing;
    if (!m) return;
    void change.run(`Remove ${m.email}`, (key) => removeTeamMemberAction({ clientUserId: m.clientUserId }, key)).then(() => setRemoving(null));
  };
  const shut = () => {
    setInviting(false);
    setSent(null);
    setEmail('');
    invite.clearError();
  };

  return (
    <>
      <div className={t.head}>
        <div>{titled ? <p>{who}</p> : <h2>{who}</h2>}</div>
        {isAdmin ? (
          <Key tone="black" size="sm" onClick={() => setInviting(true)}>
            {x.invite}
          </Key>
        ) : null}
      </div>
      <ul className={t.people}>
        {[...active, ...past].map((m) => (
          <li key={m.clientUserId} data-off={m.status !== 'ACTIVE' || undefined}>
            <span>
              <b>
                {m.email}
                {m.isYou ? <i>{x.you}</i> : null}
              </b>
              {[x.roles[m.role], m.status === 'ACTIVE' ? say(x.since, { date: dayMonth(m.since, lang) }) : x.removed, ...(m.authenticator ? [x.app] : [])].join(' · ')}
            </span>
            {isAdmin && !m.isYou && m.status === 'ACTIVE' ? (
              <MemberMenu
                member={m}
                busy={change.busy}
                words={x}
                onRole={(next) => void change.run(`Make ${m.email} ${TEAM_WORDS.en.roles[next].toLowerCase()}`, (key) => setTeamMemberRoleAction({ clientUserId: m.clientUserId, role: next }, key))}
                onRemove={() => setRemoving(m)}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {invites.length > 0 ? (
        <section className={t.waiting} aria-labelledby="invites-title">
          <h3 id="invites-title">{x.waiting.title}</h3>
          <ul className={t.people}>
            {invites.map((i) => (
              <li key={i.inviteId} data-off={i.expired || undefined}>
                <span>
                  <b>{i.email}</b>
                  {[x.roles[i.role], i.expired ? x.waiting.expired : say(x.waiting.until, { date: dayMonth(i.expiresAt, lang) }), ...(i.emailSent ? [x.waiting.sent] : [])].join(' · ')}
                </span>
                {isAdmin ? (
                  <button
                    type="button"
                    className={w.text}
                    disabled={change.busy}
                    aria-label={say(x.waiting.withdrawOf, { email: i.email })}
                    onClick={() => void change.run(`Withdraw the invitation to ${i.email}`, (key) => revokeTeamInviteAction({ inviteId: i.inviteId }, key))}
                  >
                    {x.waiting.withdraw}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {removing === null ? <Refused error={change.error} words={x} /> : null}

      <Sheet open={inviting} onClose={shut} locked={invite.busy} eyebrow={x.form.over} title={sent ? x.sent.title : x.form.title} description={sent ? undefined : x.form.body}>
        {sent ? (
          <div className={t.sent}>
            <SuccessMark />
            <p>{say(x.sent.body, { email: sent })}</p>
            <Key tone="black" onClick={shut}>
              {x.sent.key}
            </Key>
          </div>
        ) : (
          <form
            className={t.form}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (emailOk) send();
            }}
          >
            <Field label={x.form.email} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ravi@example.com" data-autofocus="" />
            <Segmented<Role>
              legend={x.form.role}
              value={role}
              onChange={setRole}
              options={[
                { value: 'OPERATOR', label: x.roles.OPERATOR, detail: x.form.OPERATOR },
                { value: 'ADMIN', label: x.roles.ADMIN, detail: x.form.ADMIN },
              ]}
            />
            <Refused error={invite.error} words={x} />
            <Key type="submit" tone="black" disabled={!emailOk} busy={invite.busy}>
              {x.form.key}
            </Key>
          </form>
        )}
      </Sheet>

      <Sheet open={removing !== null} onClose={() => setRemoving(null)} variant="dialog" locked={change.busy} title={removing ? say(x.sure.title, { email: removing.email }) : ''} description={x.sure.body}>
        <div className={t.sure}>
          <Refused error={change.error} words={x} />
          <Key tone="paper" size="md" onClick={remove} busy={change.busy}>
            {x.sure.yes}
          </Key>
          <Key tone="black" size="md" onClick={() => setRemoving(null)} disabled={change.busy}>
            {x.sure.keep}
          </Key>
        </div>
      </Sheet>
      {invite.dialog}
      {change.dialog}
    </>
  );
}

/** What an administrator and an operator each may do, and how a change to either is made. */
function May() {
  const x = TEAM_WORDS[useLang()];
  return (
    <>
      <h2 className={t.title}>{x.may.title}</h2>
      <dl className={t.may}>
        {(['ADMIN', 'OPERATOR'] as const).map((role) => (
          <div key={role}>
            <dt>{x.roles[role]}</dt>
            <dd>{x.may[role]}</dd>
          </div>
        ))}
      </dl>
      <p className={t.note}>{x.may.note}</p>
    </>
  );
}

/** The team at a trader's own desk: papers under the desk's sign. */
export function TeamScreen(team: Team) {
  return (
    <main className={shell.main}>
      <Paper>
        <People {...team} />
      </Paper>
      <Paper>
        <May />
      </Paper>
    </main>
  );
}

function Paper({ children }: { children: ReactNode }) {
  return <section className={shell.card}>{children}</section>;
}

/** The team at Bhai's window, for the account itself. */
export function TeamWindow(team: Team) {
  const { lang, inKit } = useWindow();
  const x = TEAM_WORDS[lang];
  const alone = team.members.filter((m) => m.status === 'ACTIVE').length === 1;
  return (
    <Board
      picture={<Window face={alone ? 'smile' : 'down'} inKit={inKit} />}
      left={
        <section className={t.side}>
          <May />
        </section>
      }
      right={<BhaiSlip says={!team.isAdmin ? x.says.member : alone ? x.says.alone : x.says.many} />}
    >
      <Slip>
        <p className={w.title} aria-hidden="true">
          {x.title}
        </p>
        <People {...team} titled />
      </Slip>
    </Board>
  );
}
