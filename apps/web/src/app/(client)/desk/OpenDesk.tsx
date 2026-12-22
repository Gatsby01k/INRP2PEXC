'use client';

import { useState } from 'react';
import { useCommand } from '../../../components/useCommand.tsx';
import { deskNameOf as suggest, isDeskName } from '../../../components/desk-name.ts';
import w from '../../../components/window/window.module.css';
import { openDeskAction } from '../../../server/actions/desks.ts';
import { OwnFront } from '../_own/OwnFront.tsx';
import t from '../_own/papers.module.css';
import { Field, TextArea } from '../_workspace/Field.tsx';
import { percent, sentence } from './_ui/format.ts';
import shell from '../shell.module.css';

/**
 * Opening the desk: the window it will be, shut, with its name on the sign as it is typed (DECISIONS D-47) — and the
 * three things it needs: a name, an address and a sentence. It opens as a draft; nothing is shown to anyone until it
 * goes live.
 */
export function OpenDesk({
  canAdmin,
  host,
  clientName,
  feeBps,
  claimed = null,
}: {
  canAdmin: boolean;
  host: string;
  clientName: string;
  feeBps: number;
  /** ADR 0052: the address this person tried on the trader page before signing in — offered back, theirs to change. */
  claimed?: string | null;
}) {
  const [name, setName] = useState(clientName);
  const [handle, setHandle] = useState(claimed ?? suggest(clientName));
  // A claimed address is the person's own choice: typing the desk's name must not write over it.
  const [touched, setTouched] = useState(claimed !== null);
  const [about, setAbout] = useState('');
  const { run, busy, error } = useCommand();
  const handleOk = isDeskName(handle);

  return (
    <>
      <OwnFront
        title="Your own exchange, on INRP2P"
        name={name.trim() || 'Your name'}
        deskNo={null}
        frame="blue"
        shut
        slim
        says="Your own exchange, on INRP2P"
        sub="Your page and your link, your two prices, your clients. Nobody else sees them."
      />
      <main className={shell.main}>
        <form
          className={shell.card}
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!handleOk || name.trim().length < 2) return;
            void run('Open your desk', (key) => openDeskAction({ handle, displayName: name.trim(), about: about.trim() || null }, key));
          }}
        >
          <h2 className={shell.cardTitle}>Open your desk</h2>
          <div className={t.form}>
            <Field label="Name clients see" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} error={touched && name.trim().length < 2 ? 'At least two characters.' : null} />
            <Field
              label="Your address"
              value={handle}
              maxLength={30}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              mono
              adornment={`${host}/`}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              error={touched && !handleOk ? '3–30 letters, digits and hyphens; not starting or ending with a hyphen.' : null}
              hint="Fixed once your desk has gone live."
              valid={handleOk}
            />
            <TextArea label="About your desk" hint="A line your clients read under your name. You can leave it for later." maxLength={280} placeholder="Mumbai OTC desk since 2019. IMPS and NEFT, 9 am to 11 pm." value={about} onChange={(e) => setAbout(e.target.value)} />
            {canAdmin ? null : (
              <p className={shell.info} data-tone="warning">
                An administrator of your account opens the desk.
              </p>
            )}
            {error ? (
              <p className={shell.error} role="alert">
                {sentence(error)}
              </p>
            ) : null}
            <button type="submit" className={w.key} disabled={!canAdmin || busy} aria-busy={busy || undefined}>
              {busy ? 'Opening…' : 'Open desk'}
            </button>
            <p className={t.under}>It opens as a draft. Nothing is public until you take it live.</p>
          </div>
        </form>
      </main>
      <aside className={shell.aside} aria-label="What you get">
        <section className={shell.card}>
          <h2 className={shell.cardTitle}>What you get</h2>
          <ul className={t.points}>
            <li>
              <b>Your page, your link</b>
              Clients open {host}/{handle || 'your-name'}, see your prices and deal in a minute. Or take a deal you send them in chat.
            </li>
            <li>
              <b>Your prices, your clients</b>
              You set what you pay and what you ask, and who you deal with.
            </li>
            <li>
              <b>Escrow on every deal</b>
              Rupees go straight between you and your client. The USDT waits in the deal’s own escrow until they are confirmed.
            </li>
            <li>
              <b>{percent(feeBps)} of the USDT</b>
              That is what INRP2P keeps. The rest of the margin is yours.
            </li>
          </ul>
        </section>
      </aside>
    </>
  );
}
