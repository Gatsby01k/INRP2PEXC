'use client';

import { useState } from 'react';
import { useIosBrowser } from '../../../components/AppRuntime.tsx';
import { SECURE_WORDS } from '../../../content/window/secure.ts';
import { Key } from '../_window/Key.tsx';
import { useLang } from '../../../components/window/words.tsx';
import { usePush } from '../exchange/usePush.ts';
import { ChannelSlip } from './ChannelSlip.tsx';
import { IosInstallSheet } from './IosInstall.tsx';

/**
 * ADR 0033 §2.6: notifications in this browser — what the person's Telegram would be told. ADR 0042 §2.7: one event, one
 * channel — while the person's Telegram alerts are on for this account (`telegramAlerts`) they go there, and this device
 * takes over when they are turned off or Telegram cannot reach them; the slip says which. One tap, and the browser asks.
 * Nothing shows where the deployment has no push key or the browser has no push — except on an iPhone in Safari, which
 * sends notifications only to an app on its home screen: there the slip says so, and shows how to add it (ADR 0035 §2.8).
 */
export function PushConnect({ publicKey, telegramAlerts = false }: { publicKey: string | null; telegramAlerts?: boolean }) {
  const lang = useLang();
  const x = SECURE_WORDS[lang].device;
  const push = usePush(publicKey);
  const ios = useIosBrowser();
  const [how, setHow] = useState(false);
  if (!publicKey) return null;
  if (push.state === 'unsupported') {
    return ios ? (
      <ChannelSlip titleId="push-title" title={x.iphone.title} about={x.iphone.body}>
        <Key tone="paper" size="md" onClick={() => setHow(true)}>
          {x.iphone.key}
        </Key>
        <IosInstallSheet open={how} onClose={() => setHow(false)} lang={lang} />
      </ChannelSlip>
    ) : null;
  }
  const on = push.state === 'on';
  const about = push.state === 'denied' ? x.denied : telegramAlerts ? (on ? x.behindOn : x.behindOff) : on ? x.saysOn : x.saysOff;
  return (
    <ChannelSlip titleId="push-title" title={x.title} on={on ? x.on : null} about={about}>
      {on || push.state === 'denied' ? null : (
        <Key tone="paper" size="md" busy={push.state === 'asking'} onClick={() => void push.turnOn()}>
          {x.key}
        </Key>
      )}
    </ChannelSlip>
  );
}
