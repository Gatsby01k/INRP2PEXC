import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Rate } from '@inrp2p/kernel';
import { bhaiInvite } from '@inrp2p/robot';
import { dayOf } from '@inrp2p/robot/super-over';
import { formatRate } from '@inrp2p/ui/format';
import { Door } from '../../../components/door/Door.tsx';
import { Shopfront } from '../../../components/door/Shopfront.tsx';
import { BhaiWord, Steps } from '../../../components/door/Side.tsx';
import a from '../../../components/door/ask.module.css';
import { speaking } from '../../../components/door/speaking.ts';
import { Slip, Tick } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import { FRAME_WORDS } from '../../../content/window/frame.ts';
import { LINK_WORDS } from '../../../content/window/links.ts';
import { say } from '../../../i18n/lang.ts';
import { currentLang } from '../../../i18n/server.ts';
import { marketReading } from '../../../server/market.ts';
import { pageNow } from '../../../server/page-now.ts';
import { getRuntime } from '../../../server/runtime.ts';
import { appOrigin } from '../../../server/site.ts';
import { surfaceForHost } from '../../../server/surface.ts';
import { matchOn } from '../../(client)/_play/match.ts';
import { Board } from '../../(client)/_window/Board.tsx';
import { WindowLang } from '../../../components/window/words.tsx';
import card from '../../(public)/_landing/og/card.jpg';

export const dynamic = 'force-dynamic';

const valid = (code: string) => /^[a-z0-9]{4,16}$/.test(code);

/** The card a shared link shows in WhatsApp or Telegram: who invited them, and what INRP2P is, in one line. */
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const code = (await params).code.toLowerCase();
  const invite = valid(code) ? await bhaiInvite(getRuntime().appDb, code).catch(() => null) : null;
  const title = invite ? `${invite.name} invited you to INRP2P` : 'You’re invited to INRP2P';
  const description = 'USDT ⇄ INR at the market rate. Bhai holds the USDT in escrow until the rupees land.';
  const image = { url: card.src, width: card.width, height: card.height, alt: `INRP2P Exchange. ${description}` };
  return {
    title,
    description,
    // A person's own link: shared on purpose, never indexed.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: 'INRP2P Exchange', locale: 'en_IN', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/** The rate is worth a moment of the page's time and no more: past it, the invitation goes out without it. */
const RATE_WAIT_MS = 250;

/**
 * Bring a bhai (ADR 0039): the page a person's invite link opens on `inrp2p.com/b/<code>` — who invited them, what holds
 * at the window in three lines, and the one way in. Its key goes to the same link on the app's host, which remembers the
 * code and opens the sign-in; the account they open there makes them the inviter's bhai.
 */
export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const rt = getRuntime();
  if (surfaceForHost((await headers()).get('host'), rt.hosts) !== 'PUBLIC' || !valid(code)) notFound();
  const [invite, reading, lang] = await Promise.all([bhaiInvite(rt.appDb, code), Promise.race([marketReading(), new Promise<null>((r) => setTimeout(r, RATE_WAIT_MS, null))]), currentLang()]);
  const { invite: x, how } = LINK_WORDS[lang];
  const rate = reading?.SELL_USDT ?? null;
  const inKit = matchOn(dayOf(pageNow())) !== null;
  return (
    <Door lang={lang} home="/">
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={inKit}>
        <Board
          picture={<Shopfront face="love" inKit={inKit} />}
          left={<Steps title={how.title} lines={how.sell.map(([line, note]) => [line, say(note, { who: how.other.sell })] as const)} />}
          right={<BhaiWord led={x.says[0]} line={x.says[1]} lang={lang} />}
        >
          <Slip aria-labelledby="slip-title">
            <h1 id="slip-title" className={`${w.title} ${a.big}`}>
              {invite ? say(x.title, { name: invite.name }) : x.nobody}
            </h1>
            <p className={a.sub}>{x.lede}</p>
            {rate ? (
              <dl className={`${w.fields} ${a.now}`}>
                <div className={w.field}>
                  <dt>{x.rate}</dt>
                  <dd className={w.num}>₹{formatRate(Rate.parse(rate, 'CLIENT')).replace('₹', '')}</dd>
                </div>
              </dl>
            ) : null}
            <ul className={a.ticks}>
              {x.lines.map((line) => (
                <li key={line}>
                  <Tick />
                  {line}
                </li>
              ))}
            </ul>
            <div className={a.go}>
              <a className={w.key} href={speaking(`${appOrigin()}/b/${code}`, lang)}>
                {x.key}
              </a>
              <p className={a.under}>{x.note}</p>
            </div>
          </Slip>
        </Board>
      </WindowLang>
    </Door>
  );
}
