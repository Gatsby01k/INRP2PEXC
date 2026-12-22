import { dayOf } from '@inrp2p/robot/super-over';
import { AppRuntime } from '../../components/AppRuntime.tsx';
import { Door, DoorLink } from '../../components/door/Door.tsx';
import { withTerms } from '../../content/site.ts';
import { ENTRANCE_WORDS } from '../../content/window/entrance.ts';
import { FRAME_WORDS } from '../../content/window/frame.ts';
import { currentLang } from '../../i18n/server.ts';
import { pageNow } from '../../server/page-now.ts';
import { matchOn } from '../(client)/_play/match.ts';
import { WindowLang } from '../../components/window/words.tsx';
import { EntranceSlip, type TelegramOffer } from './EntranceSlip.tsx';

/**
 * The entrance to the workspace: Bhai's window a moment before it opens (DECISIONS D-47).
 *
 * Whoever walks up to it finds the shutter half down, Bhai already looking out from under it, and one slip with one
 * question. The shutter goes up as they answer, and the window they come in to is this same one, open. Two doors: a
 * workspace to buy and sell USDT — returning to one or opening one with the same code (D-17) — and an exchange of
 * one's own, whose window has nobody's name on it yet.
 */
export async function Entrance({ home, mode = 'SIGN_IN', next, telegram = null }: { home: string; mode?: 'SIGN_IN' | 'TRADER'; next?: string; telegram?: TelegramOffer | null }) {
  const lang = await currentLang();
  const words = ENTRANCE_WORDS[lang];
  return (
    <Door
      lang={lang}
      home={home}
      side={
        <DoorLink href={home} tail={words.backTail}>
          {words.back}
        </DoorLink>
      }
    >
      {/* The app's first page for someone signed out (ADR 0035): its offline worker starts here, and the Android app's
          version leaves the address. */}
      <AppRuntime />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(pageNow())) !== null}>
        <EntranceSlip mode={mode} {...(next ? { next } : {})} telegram={telegram} words={{ ...words, toTrader: { ...words.toTrader, body: withTerms(words.toTrader.body) } }} />
      </WindowLang>
    </Door>
  );
}
