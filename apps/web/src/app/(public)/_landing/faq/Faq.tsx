import { getImageProps } from 'next/image';
import Link from 'next/link';
import { FAQ, GUIDES, SITE_PAGES, TELEGRAM, telegramUrl, withTerms } from '../../../../content/site.ts';
import { ArrowIcon, TelegramIcon } from '../icons.tsx';
import wink from '../robot/stills/robot-wink.webp';
import section from '../section.module.css';
import styles from './faq.module.css';
import { optic } from '../../../../components/optical.ts';

/**
 * Questions before a first deal: the heading, and the robot winking with the way to ask anything else as what it
 * says — the CEO on Telegram — on the left (on a phone, after the answers); the answers on the right as native
 * disclosure widgets — one open at a time where the browser groups them by name, readable and searchable without
 * script everywhere.
 */
export function Faq() {
  const { eyebrow, heading, lede, items, ask } = FAQ;
  const { ceo } = TELEGRAM;
  const { props: robot } = getImageProps({ src: wink, alt: '', width: 200, height: 200, sizes: '200px' });
  return (
    <section id="faq" className={styles.faq} aria-labelledby="faq-title">
      <div className={section.inner}>
        <div className={styles.layout}>
          <div className={styles.side}>
            <header className={styles.head}>
              <p className={section.eyebrow}>
                <span className={section.index}>07</span>
                {eyebrow}
              </p>
              <h2 id="faq-title" className={section.title} data-optic={optic(heading)}>
                {heading}
              </h2>
              <p className={`${section.lede} ${styles.lede}`}>{lede}</p>
            </header>
            <div className={styles.helper}>
              <img {...robot} className={styles.robot} loading="lazy" decoding="async" aria-hidden="true" />
              <a className={styles.ask} href={telegramUrl(ceo.handle)} target="_blank" rel="noopener">
                <span className={styles.askTitle}>{ask.title}</span>
                <span className={styles.askBody}>{ask.body}</span>
                <span className={styles.askAddress}>
                  <TelegramIcon />@{ceo.handle}
                  <ArrowIcon className={styles.askArrow} />
                </span>
              </a>
            </div>
            {/* The guides, by what people search for: the same answers at length, a page each. */}
            <nav className={styles.guides} aria-label={GUIDES.more}>
              <p className={styles.guidesTitle}>{GUIDES.more}</p>
              <ul className={styles.guideList}>
                {SITE_PAGES.filter((p) => p.path !== '/').map((p) => (
                  <li key={p.path}>
                    <Link href={p.path} className={styles.guide} prefetch={false}>
                      {p.h1}
                      <ArrowIcon className={styles.guideArrow} />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className={styles.list}>
            {items.map((item, i) => (
              <details key={item.question} className={styles.item} name="faq" open={i === 0}>
                <summary className={styles.question}>
                  <span>{item.question}</span>
                  <span className={styles.toggle} aria-hidden="true" />
                </summary>
                <div className={styles.answer}>
                  <p>{withTerms(item.answer)}</p>
                  {/* Where the answer is told at length: a section of this page, or a guide of its own. */}
                  {item.more ? (
                    'anchor' in item.more ? (
                      <a className={styles.more} href={`#${item.more.anchor}`}>
                        {item.more.label}
                        <ArrowIcon className={styles.moreArrow} />
                      </a>
                    ) : (
                      <Link className={styles.more} href={item.more.path} prefetch={false}>
                        {item.more.label}
                        <ArrowIcon className={styles.moreArrow} />
                      </Link>
                    )
                  ) : null}
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
