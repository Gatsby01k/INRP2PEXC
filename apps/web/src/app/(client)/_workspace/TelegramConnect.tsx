'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TelegramLinkView } from '@inrp2p/clients';
import { Trouble } from '../../../components/door/Trouble.tsx';
import { useCommand } from '../../../components/useCommand.tsx';
import w from '../../../components/window/window.module.css';
import { SECURE_WORDS } from '../../../content/window/secure.ts';
import { say } from '../../../i18n/lang.ts';
import { revokeTelegramLinkAction, startTelegramLinkAction } from '../../../server/actions/telegram.ts';
import { Key } from '../_window/Key.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { ChannelSlip } from './ChannelSlip.tsx';
import t from './telegram.module.css';

/** How often the slip looks again while the person is pressing Start in Telegram. */
const WAIT_POLL_MS = 3_000;

/**
 * Deal alerts in the person's own Telegram (ADR 0020 §2.14): connect in two taps — "Connect", then "Open Telegram",
 * where Start sends the bot the one-time code — and the slip turns to "On" by itself. Disconnecting takes one tap; so
 * does `/stop` in the chat. Nothing shows when no bot is configured.
 */
export function TelegramConnect({ view, botConfigured, title }: { view: TelegramLinkView; botConfigured: boolean; title?: string }) {
  const words = SECURE_WORDS[useLang()];
  const x = words.alerts;
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const { run, busy, error, dialog } = useCommand();
  const on = view.status === 'ACTIVE';
  const waiting = !on && (url !== null || view.status === 'PENDING');

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, WAIT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [waiting, router]);

  if (!botConfigured) return null;

  const connect = async () => {
    const out = await run('Connect Telegram', (key) => startTelegramLinkAction(key));
    if (out.ok) setUrl(out.result.url);
  };

  return (
    <ChannelSlip
      titleId="telegram-title"
      title={title ?? x.title}
      on={on ? x.on : null}
      about={on ? (view.username ? say(x.body.on[0], { who: `@${view.username}` }) : x.body.on[1]) : waiting ? x.body.waiting : x.body.off}
    >
      {error ? <Trouble>{error}</Trouble> : null}
      {on ? (
        <button type="button" className={`${w.text} ${t.leave}`} disabled={busy} onClick={() => void run('Disconnect Telegram', (key) => revokeTelegramLinkAction(key))}>
          {words.telegram.disconnect}
        </button>
      ) : url ? (
        <a className={w.key} data-tone="black" data-size="md" href={url} target="_blank" rel="noreferrer">
          {x.open}
        </a>
      ) : (
        <Key tone="black" size="md" busy={busy} onClick={() => void connect()}>
          {view.status === 'PENDING' ? x.renew : x.connect}
        </Key>
      )}
      {dialog}
    </ChannelSlip>
  );
}
