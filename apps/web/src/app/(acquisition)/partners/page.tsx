import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { SITE_NAME, plainTerms, telegramUrl, withTerms } from '../../../content/site.ts';
import { PARTNERS_PAGE } from '../../../content/partners.ts';
import { TRADERS_TELEGRAM } from '../../../content/traders.ts';
import { getRuntime } from '../../../server/runtime.ts';
import { publicOrigin, requestNonce } from '../../../server/site.ts';
import { PARTNERS_PATH, surfaceForHost } from '../../../server/surface.ts';
import card from '../../(public)/_landing/og/card-traders.jpg';
import { PartnerRequest } from '../_partners/PartnerRequest.tsx';
import { PartnersShell } from '../_partners/PartnersShell.tsx';
import { Glyph, type GlyphName, TelegramGlyph } from '../_traders/glyphs.tsx';
import traders from '../_traders/traders.module.css';
import styles from '../_partners/partners.module.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const origin = await publicOrigin();
  const url = `${origin}${PARTNERS_PATH}`;
  const { meta } = PARTNERS_PAGE;
  const image = { url: card.src, width: card.width, height: card.height, alt: `${SITE_NAME}. ${meta.ogTitle}` };
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: url },
    openGraph: { title: meta.ogTitle, description: meta.description, url, type: 'website', siteName: SITE_NAME, locale: 'en_IN', images: [image] },
    twitter: { card: 'summary_large_image', title: meta.ogTitle, description: meta.description, images: [image] },
  };
}

/** The page's questions, marked up as an FAQ for search — the same words the page shows. */
function structuredData(origin: string): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url: `${origin}${PARTNERS_PATH}`,
    mainEntity: PARTNERS_PAGE.faq.items.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: plainTerms(q.answer) } })),
  };
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}

const KIND_GLYPH: Record<(typeof PARTNERS_PAGE.who.kinds)[number]['key'], GlyphName> = { otc: 'clients', lp: 'flow', psp: 'bank' };

function Head({ index, eyebrow, title, lede, id }: { index: string; eyebrow: string; title: string; lede?: string; id: string }) {
  return (
    <header className={traders.head}>
      <p className={traders.kicker}>
        <span className={traders.kickerIndex}>{index}</span>
        {eyebrow}
      </p>
      <h2 id={id} className={traders.h2}>
        {title}
      </h2>
      {lede ? <p className={traders.sub}>{lede}</p> : null}
    </header>
  );
}

/**
 * `inrp2p.com/partners` (ADR 0052) — for the owner of an OTC desk, a liquidity provider, a payment business. Not a
 * sign-up: what INRP2P is between two businesses, what works today, what it will not do, and a request written out for
 * the founder. The proxy keeps the visitor's attribution here as on the trader page, so a request is counted against the
 * post or the message that brought it. Server markup in the trader page's room; one island, the ticket.
 */
export default async function PartnersPage() {
  const h = await headers();
  if (surfaceForHost(h.get('host'), getRuntime().hosts) !== 'PUBLIC') notFound();
  const nonce = await requestNonce();
  const origin = await publicOrigin();
  const { hero, request, who, how, ready, faq, closing } = PARTNERS_PAGE;
  const ceo = TRADERS_TELEGRAM.ceo.handle;
  return (
    <PartnersShell>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: structuredData(origin) }} />

      <section className={`${traders.hero} ${styles.hero}`} aria-labelledby="partners-title">
        <div className={`${traders.heroInner} ${styles.heroInner}`}>
          <div className={traders.heroCopy}>
            <p className={traders.eyebrow}>
              <span className={traders.eyebrowNode} aria-hidden="true" />
              {hero.eyebrow}
            </p>
            <h1 id="partners-title" className={`${traders.title} ${styles.title}`}>
              <span className={traders.titleLead}>{hero.title.lead}</span> <span className={traders.titleAccent}>{hero.title.accent}</span>
            </h1>
            <p className={`${traders.lede} ${styles.lede}`}>{hero.lede}</p>
            <div className={traders.actions}>
              <a className={traders.cta} href="#request">
                {hero.cta}
                <Glyph name="arrow" size={20} stroke={2} />
              </a>
              <a className={traders.ghost} href={telegramUrl(ceo)} target="_blank" rel="noopener">
                <TelegramGlyph className={traders.telegram} size={22} />
                {hero.ceo}
              </a>
            </div>
            <ul className={traders.assurances}>
              {hero.assurances.map((a) => (
                <li key={a} className={traders.assurance}>
                  <Glyph name="check" size={18} stroke={2.2} className={traders.tick} />
                  {a}
                </li>
              ))}
            </ul>
          </div>
          <PartnerRequest copy={request} ceoHandle={ceo} />
        </div>
      </section>

      <section id="who" aria-labelledby="who-title">
        <div className={traders.inner}>
          <Head index="01" eyebrow={who.eyebrow} title={who.heading} lede={who.lede} id="who-title" />
          <ul className={styles.kinds}>
            {who.kinds.map((k) => (
              <li key={k.key} className={styles.kind}>
                <span className={styles.kindGlyph}>
                  <Glyph name={KIND_GLYPH[k.key]} />
                </span>
                <h3 className={styles.kindTitle}>{k.title}</h3>
                <p className={styles.kindBody}>{k.body}</p>
                <ul className={styles.kindPoints}>
                  {k.points.map((p) => (
                    <li key={p}>
                      <Glyph name="check" size={16} stroke={2.4} className={traders.tick} />
                      {p}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" className={styles.how} aria-labelledby="how-title">
        <div className={traders.inner}>
          <Head index="02" eyebrow={how.eyebrow} title={how.heading} lede={how.lede} id="how-title" />
          <ol className={styles.steps}>
            {how.steps.map((s, i) => (
              <li key={s.title} className={styles.step}>
                <span className={styles.stepNo} aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className={styles.stepTitle}>{s.title}</h3>
                <p className={styles.stepBody}>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="ready" aria-labelledby="ready-title">
        <div className={traders.inner}>
          <Head index="03" eyebrow={ready.eyebrow} title={ready.heading} lede={ready.lede} id="ready-title" />
          <div className={styles.ledger}>
            <div className={styles.ledgerCol}>
              <h3 className={styles.ledgerTitle}>{ready.today.title}</h3>
              <ul className={styles.ledgerList}>
                {ready.today.items.map((item) => (
                  <li key={item}>
                    <Glyph name="check" size={18} stroke={2.2} className={traders.tick} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className={`${styles.ledgerCol} ${styles.ledgerNever}`}>
              <h3 className={styles.ledgerTitle}>{ready.never.title}</h3>
              <ul className={styles.ledgerList}>
                {ready.never.items.map((item) => (
                  <li key={item}>
                    <Glyph name="cross" size={18} stroke={2.2} className={styles.cross} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="questions" aria-labelledby="questions-title">
        <div className={`${traders.inner} ${styles.faq}`}>
          <Head index="04" eyebrow={faq.eyebrow} title={faq.heading} id="questions-title" />
          <div className={traders.faqList}>
            {faq.items.map((item) => (
              <details key={item.question} className={traders.faqItem} name="partners-faq">
                <summary className={traders.faqQ}>
                  {item.question}
                  <span className={traders.faqPlus} aria-hidden="true" />
                </summary>
                <p className={traders.faqA}>{withTerms(item.answer)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.closing} aria-labelledby="closing-title">
        <div className={styles.closingInner}>
          <h2 id="closing-title" className={traders.h2}>
            {closing.title}
          </h2>
          <p className={traders.sub}>{closing.body}</p>
          <a className={traders.cta} href="#request">
            {closing.cta}
            <Glyph name="arrow" size={20} stroke={2} />
          </a>
        </div>
      </section>
    </PartnersShell>
  );
}
