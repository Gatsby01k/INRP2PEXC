'use client';

import type { DeskSummary } from '@inrp2p/traders';
import { CopyIcon, useCopy } from '../../_deal/Copy.tsx';
import w from '../../../../components/window/window.module.css';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';
import { type DeskPrices, pageNow } from './page-now.ts';

/** The desk's own address, to be given out: opened, copied, or handed to whatever this device shares with. */
export function PageCard({ host, desk, prices }: { host: string; desk: DeskSummary; prices: DeskPrices }) {
  const { handle, displayName: name } = desk;
  const { up, says } = pageNow(desk, prices);
  const url = `https://${host}/${handle}`;
  const { copied, copy } = useCopy(url);
  const share = async () => {
    if (typeof navigator.share === 'function') await navigator.share({ title: name, text: `${name}: my USDT prices, live. Every deal waits in escrow until the rupees are in.`, url }).catch(() => {});
    else await copy();
  };
  return (
    <section className={shell.card} aria-labelledby="own-page-title">
      <div className={shell.cardHead}>
        <h2 id="own-page-title" className={shell.cardTitle}>
          Your page
        </h2>
        {up ? (
          <a className={shell.textAction} href={url} target="_blank" rel="noreferrer">
            Open
          </a>
        ) : null}
      </div>
      <p className={t.link}>
        {host}/<b>{handle}</b>
      </p>
      <p className={t.under}>{says}</p>
      <div className={t.keys} data-close="">
        <button type="button" className={w.key} data-tone="black" data-size="md" onClick={() => void copy()}>
          <CopyIcon done={copied} size={21} />
          <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
        </button>
        {up ? (
          <button type="button" className={w.key} data-tone="paper" data-size="md" onClick={() => void share()}>
            Share
          </button>
        ) : null}
      </div>
    </section>
  );
}
