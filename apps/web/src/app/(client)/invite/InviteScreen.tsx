'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { BhaiState } from '@inrp2p/robot';
import { RobotFigure } from '../_assistant/RobotFigure.tsx';
import { requestBhaiPayoutAction } from '../../../server/actions/bhai.ts';
import { CopyIcon, ShareIcon } from '../_workspace/icons.tsx';
import shell from '../shell.module.css';
import styles from './invite.module.css';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/**
 * Bring a bhai (ADR 0039): the link on Bhai's own orange stage, one tap to WhatsApp or Telegram; what it has earned; the
 * people it brought; and the one button that sends it all to the person's wallet.
 */
export function InviteScreen({ state, link, pct }: { state: BhaiState; link: string | null; pct: string }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!state.enabled || !link) {
    return (
      <section className={`${shell.brandField} ${styles.stage}`} aria-label="Bring a bhai">
        <div className={styles.copy}>
          <span className={styles.chip}>Soon</span>
          <h2 className={styles.title}>Bring a bhai opens soon.</h2>
          <p className={styles.lede}>Your own link to share, and a share of our fee on every deal your friends make.</p>
        </div>
        <RobotFigure mood="ready" className={styles.robot} />
      </section>
    );
  }

  const text = `I trade USDT ⇄ INR on INRP2P — market rate, and Bhai holds the USDT in escrow till the rupees land. Open your account with my link: ${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  const share = async () => {
    if (navigator.share) await navigator.share({ title: 'INRP2P', text, url: link }).catch(() => undefined);
    else await copy();
  };
  const withdraw = async () => {
    setBusy(true);
    setNote(null);
    const out = await requestBhaiPayoutAction(crypto.randomUUID());
    setBusy(false);
    setNote(out.ok ? `${out.result.amount} USDT is on its way to ${short(out.result.address)}.` : out.message);
  };

  const deals = state.friends.reduce((n, f) => n + f.deals, 0);
  return (
    <div className={styles.page}>
      <section className={`${shell.brandField} ${styles.stage}`} aria-labelledby="bhai-title">
        <div className={styles.copy}>
          <span className={styles.chip}>
            <i className={styles.dot} aria-hidden="true" />
            {pct} of our fee · {state.months} months
          </span>
          <h2 id="bhai-title" className={styles.title}>
            Bring a bhai.
            <span className={styles.soft}> Earn on every deal they make.</span>
          </h2>
          <p className={styles.lede}>
            Anyone who opens an account through your link is your bhai. For {state.months} months, {pct} of INRP2P’s fee on each of their deals is yours — whether they
            trade as a client or as a trader.
          </p>
          <div className={styles.link}>
            <span className={styles.linkText} data-testid="bhai-link">{link.replace(/^https?:\/\//, '')}</span>
            <button type="button" className={styles.copyButton} onClick={() => void copy()} aria-label="Copy your link">
              <CopyIcon className={styles.icon} />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className={styles.share}>
            <a className={styles.whatsapp} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
            <a className={styles.telegram} href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text.replace(`: ${link}`, ''))}`} target="_blank" rel="noreferrer">
              Telegram
            </a>
            <button type="button" className={styles.more} onClick={() => void share()}>
              <ShareIcon className={styles.icon} />
              Share
            </button>
          </div>
        </div>
        <RobotFigure mood="success" className={styles.robot} />
      </section>

      <section className={styles.figures} aria-label="What your link earned">
        <div><span>Bhais</span><b>{state.friends.length}</b></div>
        <div><span>Their deals</span><b>{deals}</b></div>
        <div><span>Earned</span><b>{state.earned} <small>USDT</small></b></div>
        <div className={styles.available}>
          <span>Available</span>
          <b>{state.available} <small>USDT</small></b>
          {state.canWithdraw ? (
            <button type="button" className={styles.withdraw} onClick={() => void withdraw()} disabled={busy}>
              {busy ? 'Sending…' : `Withdraw to ${short(state.wallet!.address)}`}
            </button>
          ) : state.pending !== '0' ? (
            <em>{state.pending} USDT on its way</em>
          ) : !state.wallet ? (
            <em><Link href="/destinations">Add a TRC20 wallet</Link> to withdraw</em>
          ) : (
            <em>Withdraw from {state.minPayout} USDT</em>
          )}
        </div>
      </section>
      {note ? <p className={styles.note} role="status">{note}</p> : null}

      {state.friends.length > 0 ? (
        <section className={styles.list} aria-label="Your bhais">
          <h3>Your bhais</h3>
          <ul>
            {state.friends.map((f) => (
              <li key={`${f.name}-${f.joinedAt}`}>
                <span className={styles.avatar} aria-hidden="true">{f.name.slice(0, 1).toUpperCase()}</span>
                <span className={styles.who}>
                  <b>{f.name}</b>
                  <small>joined {day(f.joinedAt)} · till {day(f.endsAt)}</small>
                </span>
                <span className={styles.nums}>
                  <b>{f.earned} USDT</b>
                  <small>{f.deals} {f.deals === 1 ? 'deal' : 'deals'}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={styles.how} aria-label="How it works">
        <div><b>1</b><span>Send your link on WhatsApp or Telegram.</span></div>
        <div><b>2</b><span>Your friend opens an account through it.</span></div>
        <div><b>3</b><span>Every deal they complete adds {pct} of our fee to yours — withdraw from {state.minPayout} USDT.</span></div>
      </section>

      {state.payouts.length > 0 ? (
        <section className={styles.list} aria-label="Withdrawals">
          <h3>Withdrawals</h3>
          <ul>
            {state.payouts.map((p) => (
              <li key={`${p.at}-${p.amount}`}>
                <span className={styles.who}>
                  <b>{p.amount} USDT</b>
                  <small>{day(p.at)}</small>
                </span>
                <span className={styles.nums}>
                  {p.status === 'PAID' && p.txHash ? (
                    <a href={`https://tronscan.org/#/transaction/${p.txHash}`} target="_blank" rel="noreferrer">Sent ↗</a>
                  ) : (
                    'On its way'
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
