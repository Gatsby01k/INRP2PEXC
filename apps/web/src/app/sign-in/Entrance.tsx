import { dayOf } from '@inrp2p/robot/super-over';
import { AppRuntime } from '../../components/AppRuntime.tsx';
import { Door, DoorLink } from '../../components/door/Door.tsx';
import { withTerms } from '../../content/site.ts';
import { ENTRANCE_WORDS } from '../../content/window/entrance.ts';
import { FRAME_WORDS } from '../../content/window/frame.ts';
import { currentLang } from '../../i18n/server.ts';
import { askedSlip } from '../../server/asked.ts';
import { pageNow } from '../../server/page-now.ts';
import { traderStartIsOpen } from '../../server/trader-start.ts';
import { matchOn } from '../(client)/_play/match.ts';
import { WindowLang } from '../../components/window/words.tsx';
import { type DeskAddress, EntranceSlip, type TelegramOffer } from './EntranceSlip.tsx';

/**
 * The entrance to the workspace: Bhai's window a moment before it opens (DECISIONS D-47).
 *
 * Whoever walks up to it finds the shutter half down, Bhai already looking out from under it, and one slip with one
 * question. The shutter goes up as they answer, and the window they come in to is this same one, open. Two doors: a
 * workspace to buy and sell USDT — returning to one or opening one with the same code (D-17) — and an exchange of
 * one's own, whose window has nobody's name on it yet.
 *
 * Whoever comes on the way to a deal they wrote on the site finds it printed on the slip, and a trader finds the address
 * they picked there on the slip and on the shutter (D-52). A trader's steps are the programme's as it stands (ADR 0040).
 */
export async function Entrance({ home, mode = 'SIGN_IN', next, telegram = null, address = null }: { home: string; mode?: 'SIGN_IN' | 'TRADER'; next?: string; telegram?: TelegramOffer | null; address?: DeskAddress | null }) {
  const lang = await currentLang();
  const words = ENTRANCE_WORDS[lang];
  const [asked, open] = await Promise.all([mode === 'SIGN_IN' ? askedSlip(next ?? null, lang) : null, mode === 'TRADER' && traderStartIsOpen()]);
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
        <EntranceSlip mode={mode} {...(next ? { next } : {})} telegram={telegram} asked={asked} address={address} open={open} words={{ ...words, toTrader: { ...words.toTrader, body: withTerms(words.toTrader.body) } }} />
      </WindowLang>
    </Door>
  );
}
