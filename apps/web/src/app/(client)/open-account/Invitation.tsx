'use client';

import { useRouter } from 'next/navigation';
import type { MyInviteRow } from '@inrp2p/clients';
import a from '../../../components/door/ask.module.css';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { useCommand } from '../../../components/useCommand.tsx';
import w from '../../../components/window/window.module.css';
import type { OpenWords } from '../../../content/window/open-account.ts';
import { dayMonth } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { acceptTeamInviteAction } from '../../../server/actions/team.ts';
import { sentence } from '../traders/_ui/format.ts';
import { Key } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';

/**
 * An invitation to somebody's team, waiting for the email this person signed in with (ADR 0020 §2.11), on top of the slip
 * that opens an account of their own: joining makes them a user of that account with the invitation's role.
 */
export function Invitation({ invite: i, words: x }: { invite: MyInviteRow; words: OpenWords['invited'] }) {
  const { lang } = useWindow();
  const router = useRouter();
  const { run, busy, error, dialog } = useCommand();
  const id = `invite-${i.inviteId}`;
  return (
    <section className={a.offer} aria-labelledby={id}>
      <h2 id={id} className={w.title}>
        {say(x.title, { name: i.clientName })}
      </h2>
      <p className={a.sub}>{say(x.as[i.role === 'ADMIN' ? 'ADMIN' : 'OPERATOR'], { date: dayMonth(i.expiresAt, lang) })}</p>
      <div className={a.go}>
        <Key
          busy={busy}
          busyLabel={x.key}
          onClick={() =>
            void run(`Join ${i.clientName}`, (key) => acceptTeamInviteAction({ inviteId: i.inviteId }, key)).then((out) => {
              if (out.ok) router.push('/desk');
            })
          }
        >
          {x.key}
        </Key>
        {error ? <Trouble>{sentence(error)}</Trouble> : <p className={a.under}>{x.note}</p>}
      </div>
      {dialog}
    </section>
  );
}
