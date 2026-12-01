import { getImageProps } from 'next/image';
import Link from 'next/link';
import { FLOW, HERO, OTC, TELEGRAM, telegramUrl } from '../../../../content/site.ts';
import { Island } from '../../../../components/Island.tsx';
import { optic } from '../../../../components/optical.ts';
import { appOrigin } from '../../../../server/site.ts';
import still from '../../../(client)/_assistant/stills/robot-none.webp';
import { ArrowIcon, TelegramIcon } from '../icons.tsx';
import section from '../section.module.css';
import { OtcTicket } from './OtcTicket.tsx';
import styles from './otc.module.css';

type PointKey = (typeof OTC.points)[number]['key'];

/** The desk's four points, each drawn in the kit's hand: one stroke weight, round joins, a 24-unit grid. */
const GLYPHS: Record<PointKey, string> = {
  // One price: a tag.
  rate: 'M4 12.3V5.5A1.5 1.5 0 0 1 5.5 4h6.8l7.4 7.4a1.5 1.5 0 0 1 0 2.1l-6.2 6.2a1.5 1.5 0 0 1-2.1 0Z M8.6 7.3a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z',
  // The escrow: a lock.
  escrow: 'M6.5 10.5h11a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1Z M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5 M12 14.2v2.2',
  // The team: two people.
  team: 'M9 11.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z M3 19.5c.5-3.3 2.9-5.2 6-5.2s5.5 1.9 6 5.2 M15.5 5.3a3.2 3.2 0 0 1 0 5.8 M17.8 14.8c1.8.7 2.9 2.3 3.2 4.7',
  // The record: a sheet with its lines.
  record: 'M7 3.5h7.5L19 8v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z M14 3.8V8.5h4.7 M8.8 12.5h6.4 M8.8 16h4.2',
};

/**
 * The OTC desk: the same product, told to whoever moves size. A large deal is priced whole — one firm rate for every
 * USDT in it — under the same escrow, with the team on one account and the deal on record; and a person to talk to
 * before a first one. On the left the four points and the way to the CEO; on the right, on the robot's black glass, a
 * ticket the visitor sizes themselves at the market's own rate, with Bhai behind it (OtcTicket.tsx).
 *
 * Server markup but for the ticket; every word of it reads without script.
 */
export function Otc() {
  const { eyebrow, heading, lede, points, desk, more, ticket } = OTC;
  const { ceo } = TELEGRAM;
  const { props: robot } = getImageProps({ src: still, alt: '', width: 300, height: 300, sizes: '(max-width: 979px) 190px, 300px' });
  return (
    <section id="otc" className={styles.otc} aria-labelledby="otc-title">
      <div className={section.inner}>
        <header className={section.head}>
          <div>
            <p className={section.eyebrow}>
              <span className={section.index}>04</span>
              {eyebrow}
            </p>
            <h2 id="otc-title" className={section.title} data-optic={optic(heading)}>
              {heading}
            </h2>
          </div>
          <p className={section.lede}>{lede}</p>
        </header>

        <div className={styles.body}>
          <div className={styles.side}>
            <ul className={styles.points}>
              {points.map((p) => (
                <li key={p.key} className={styles.point}>
                  <span className={styles.pointIcon} aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" focusable="false">
                      <path d={GLYPHS[p.key]} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div>
                    <h3 className={styles.pointTitle}>{p.title}</h3>
                    <p className={styles.pointBody}>{p.body}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className={styles.desk}>
              <a className={styles.talk} href={telegramUrl(ceo.handle)} target="_blank" rel="noopener">
                <span className={styles.talkIcon}>
                  <TelegramIcon />
                </span>
                <span className={styles.talkText}>
                  <b>{desk.title}</b>
                  <span>{desk.body}</span>
                  <span className={styles.talkHandle}>
                    @{ceo.handle}
                    <ArrowIcon />
                  </span>
                </span>
              </a>
              <Link className={styles.more} href={more.path} prefetch={false}>
                {more.label}
                <ArrowIcon />
              </Link>
            </div>
          </div>

          {/* Without its script the desk is still a way in: the same request, at the amount it opens on. */}
          <Island
            fallback={
              <a className={section.cta} href={`${appOrigin()}/exchange?direction=sell&amount=${ticket.amounts[2]}`}>
                {ticket.cta}
                <ArrowIcon />
              </a>
            }
          >
          <OtcTicket
            copy={ticket}
            sides={{ amount: HERO.quote.amount, counter: HERO.quote.counter, option: FLOW.direction.options, label: FLOW.direction.label }}
            robot={{ src: robot.src, srcSet: robot.srcSet, sizes: robot.sizes, width: robot.width, height: robot.height }}
            appOrigin={appOrigin()}
          />
          </Island>
        </div>
      </div>
    </section>
  );
}
