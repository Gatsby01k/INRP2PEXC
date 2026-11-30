import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getImageProps } from 'next/image';
import { bhaiInvite } from '@inrp2p/robot';
import mark from '../../../../../../brand/inrp2p-mark.png';
import card from '../../(public)/_landing/og/card.jpg';
import { RobotFigure } from '../../(client)/_assistant/RobotFigure.tsx';
import { getRuntime } from '../../../server/runtime.ts';
import { appOrigin } from '../../../server/site.ts';
import { surfaceForHost } from '../../../server/surface.ts';
import shell from '../../(client)/shell.module.css';
import frame from '../../public-desk/storefront.module.css';
import styles from './invite.module.css';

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

/**
 * Bring a bhai (ADR 0039): the page a person's invite link opens on `inrp2p.com/b/<code>` — who invited them, what the
 * exchange does in three lines, and the one way in. Its button goes to the same link on the app's host, which remembers
 * the code and opens the sign-in; the account they open there makes them the inviter's bhai.
 */
export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const rt = getRuntime();
  if (surfaceForHost((await headers()).get('host'), rt.hosts) !== 'PUBLIC' || !valid(code)) notFound();
  const invite = await bhaiInvite(rt.appDb, code);
  const { props: markProps } = getImageProps({ src: mark, alt: '', width: 22, height: 22 });
  return (
    <div className={frame.page}>
      <div className={frame.backdrop} aria-hidden="true">
        <span className={frame.glow} />
      </div>
      <header className={frame.bar}>
        <a className={frame.by} href="/">
          <img {...markProps} className={frame.byMark} />
          <span>
            <strong>INRP2P Exchange</strong>
          </span>
        </a>
      </header>
      <main className={styles.main}>
        <section className={`${shell.brandField} ${styles.stage}`} aria-labelledby="invite-title">
          <div className={styles.copy}>
            <span className={styles.chip}>
              <i className={styles.dot} aria-hidden="true" />
              {invite ? `${invite.name} invited you` : 'You’re invited'}
            </span>
            <h1 id="invite-title" className={styles.title}>
              USDT ⇄ INR at the market rate.
              <span className={styles.soft}> Bhai holds the USDT till the rupees land.</span>
            </h1>
            <ul className={styles.points}>
              <li>One firm price for the whole amount</li>
              <li>The USDT waits in escrow, released only on the seller’s word</li>
              <li>Rupees straight to your own bank, by IMPS or UPI</li>
            </ul>
            <a className={styles.cta} href={`${appOrigin()}/b/${code}`}>
              Open your account
              <svg viewBox="0 0 20 20" aria-hidden="true" className={styles.arrow}>
                <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
            <p className={styles.fine}>A minute with your email or Telegram.</p>
          </div>
          <RobotFigure mood="ready" className={styles.robot} />
        </section>
      </main>
    </div>
  );
}
