import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { type DeskPage, deskPage } from '@inrp2p/traders';
import { formatDuration, groupDigits } from '@inrp2p/ui/format';
import { DOWN, Shopfront } from '../../../components/door/Shopfront.tsx';
import { frameOf } from '../../../components/window/OwnWindow.tsx';
import { SignLights } from '../../../components/window/Sign.tsx';
import { ROOM } from '../../../components/window/over.ts';
import w from '../../../components/window/window.module.css';
import { getRuntime } from '../../../server/runtime.ts';
import { appOrigin, publicOrigin } from '../../../server/site.ts';
import { TRADERS_PATH, surfaceForHost } from '../../../server/surface.ts';
import { SiteTop } from '../../(public)/_site/SiteTop.tsx';
import f from '../../(public)/_site/site.module.css';
import s from '../desk.module.css';
import { DeskState } from './DeskState.tsx';
import { DeskTicket } from './DeskTicket.tsx';

export const dynamic = 'force-dynamic';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (iso: string) => {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/** The desk behind `inrp2p.com/<handle>` — on the public host only, and never a draft. */
async function load(handle: string): Promise<DeskPage> {
  const surface = surfaceForHost((await headers()).get('host'), getRuntime().hosts);
  if (surface !== 'PUBLIC') notFound();
  const page = await deskPage(getRuntime().appDb, handle);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const page = await load(handle);
  const origin = await publicOrigin();
  const description = page.about ?? `Sell or buy USDT for rupees with ${page.displayName}. Every deal settles through INRP2P’s escrow.`;
  return {
    metadataBase: new URL(origin),
    title: `${page.displayName} — USDT ⇄ INR`,
    description,
    alternates: { canonical: `/${page.handle}` },
    // A live desk's page is its shop window and may be found; a paused one says so and is not offered to a crawler.
    robots: page.status === 'LIVE' ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: { title: `${page.displayName} on INRP2P Exchange`, description, url: `/${page.handle}`, siteName: 'INRP2P Exchange', type: 'website', locale: 'en_IN' },
  };
}

const STEPS = [
  { title: 'A firm price', body: 'Sign in with your email and ask: the price is fixed for a minute, with exactly what you send and receive.' },
  { title: 'USDT into escrow', body: 'Whoever sells puts the USDT into the deal’s own address, held by INRP2P. Rupees move by IMPS or NEFT, account to account.' },
  { title: 'Released on confirmation', body: 'Once the rupees are confirmed, INRP2P releases the USDT from escrow — never before.' },
] as const;

/**
 * A desk's own page (ADR 0020 §2.10), their window as a client finds it on the street: its name in lights, what it says
 * about itself, its record from the books, and its live prices with a slip that works out what the client gets. The
 * shutter is down while the desk is paused, or has no prices. Nothing about its clients, volumes, its own USDT or
 * INRP2P's fee. The way on is the client's workspace, where a firm price is asked for after signing in.
 */
export default async function PublicDeskPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const page = await load(handle);
  const app = appOrigin();
  const live = page.status === 'LIVE';
  const priced = Boolean(page.prices.SELL_USDT ?? page.prices.BUY_USDT);
  const open = live && priced;
  const { completedDeals, medianMinutes } = page.record;
  // Migration 0069: the number the desk was given the first time it was live, and keeps.
  const no = page.deskNo ? `Desk №${page.deskNo}` : null;

  return (
    <div className={`${ROOM} ${f.site}`}>
      <SiteTop room="escrow" brandLabel="Escrow by INRP2P Exchange" links={[]} linksLabel="INRP2P">
        <a className={f.tool} href={`${app}/sign-in`}>
          Sign in
        </a>
      </SiteTop>

      <main className={s.main}>
        <div className={s.stage} data-shut={!open || undefined}>
          <div className={s.front}>
            <h1 className={s.name}>
              <SignLights text={page.displayName} />
            </h1>
            <Shopfront frame={frameOf(page.deskNo)} down={open ? DOWN.open : DOWN.closed} paint={live ? 'BACK SOON' : 'CLOSED'} />
          </div>

          {open ? (
            <DeskTicket handle={page.handle} displayName={page.displayName} prices={page.prices} appOrigin={app} no={no} />
          ) : (
            <section className={`${w.slip} ${s.slip} ${s.shut}`} aria-label="Prices">
              <DeskState is={live ? 'away' : 'paused'} no={no} />
              <b>{live ? 'No prices right now' : `${page.displayName} is not taking deals right now`}</b>
              <p>Come back a little later — the desk sets its prices through the day.</p>
              <span className={w.zig} aria-hidden="true" />
            </section>
          )}

          <p className={s.about}>{page.about ?? 'Sell USDT for rupees, or buy USDT with rupees — at this desk’s own prices.'}</p>
          <dl className={s.record}>
            <div>
              <dt>Deals completed</dt>
              <dd>{groupDigits(String(completedDeals))}</dd>
            </div>
            {medianMinutes === null ? null : (
              <div>
                <dt>Usual time</dt>
                <dd>{formatDuration(medianMinutes * 60_000)}</dd>
              </div>
            )}
            <div>
              <dt>On INRP2P since</dt>
              <dd>{monthYear(page.since)}</dd>
            </div>
          </dl>
          <p className={s.note}>
            Rupees go straight between you and {page.displayName}. The USDT waits in the deal’s own escrow, held by INRP2P, and is released only when the rupees are confirmed.
          </p>
        </div>

        <section className={s.how} aria-labelledby="how-title">
          <h2 id="how-title">How a deal works</h2>
          <ol className={s.steps}>
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span aria-hidden="true">{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className={s.foot}>
        <p>{page.displayName} is an independent desk on INRP2P Exchange. Its prices are its own.</p>
        {/* ADR 0052: every desk's page is a way in for the next desk — and says whose page sent them (`ref`). */}
        <a href={`${TRADERS_PATH}?ref=${page.handle}&utm_source=desk&utm_medium=page&utm_campaign=naam`}>Open an exchange of your own</a>
        <a href="/">INRP2P Exchange</a>
      </footer>
    </div>
  );
}
