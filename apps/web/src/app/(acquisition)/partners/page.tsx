import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { SignLights } from '../../../components/window/Sign.tsx';
import { Tick } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import { SITE_NAME, plainTerms, telegramUrl, withTerms } from '../../../content/site.ts';
import { PARTNERS_PAGE } from '../../../content/partners.ts';
import { TRADERS_TELEGRAM } from '../../../content/traders.ts';
import { getRuntime } from '../../../server/runtime.ts';
import { publicOrigin, requestNonce } from '../../../server/site.ts';
import { PARTNERS_PATH, surfaceForHost } from '../../../server/surface.ts';
import card from '../../(public)/_landing/og/card-traders.jpg';
import { PartnerRequest } from '../_partners/PartnerRequest.tsx';
import { PartnersShell } from '../_partners/PartnersShell.tsx';
import { Cross, TelegramGlyph } from '../_traders/glyphs.tsx';
import { Head } from '../_traders/Head.tsx';
import { OwnFront } from '../_traders/OwnFront.tsx';
import t from '../_traders/traders.module.css';
import p from '../_partners/partners.module.css';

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

/**
 * `inrp2p.com/partners` (ADR 0052) — for the owner of an OTC desk, a liquidity provider, a payment business. Not a
 * sign-up: what INRP2P is between two businesses, what works today, what it will not do, and a request written out for
 * the founder. The proxy keeps the visitor's attribution here as on the trader page, so a request is counted against the
 * post or the message that brought it. Server markup on the trader page's own parts; one island, the request.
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

      <section className={p.hero} aria-labelledby="partners-title">
        <div className={p.title}>
          <p>{hero.eyebrow}</p>
          <h1 id="partners-title">
            {hero.title.lead} <span>{hero.title.accent}</span>
          </h1>
        </div>
        <div className={p.more}>
          <p>{hero.lede}</p>
          <div className={p.actions}>
            <a className={w.key} data-tone="black" href="#request">
              {hero.cta}
            </a>
            <a className={w.key} data-tone="paper" href={telegramUrl(ceo)} target="_blank" rel="noopener">
              <TelegramGlyph className={t.telegram} size={24} />
              {hero.ceo}
            </a>
          </div>
          <ul className={p.assure}>
            {hero.assurances.map((a) => (
              <li key={a}>
                <Tick />
                {a}
              </li>
            ))}
          </ul>
        </div>
        <PartnerRequest copy={request} ceoHandle={ceo} />
      </section>

      <section id="who" className={t.part} aria-labelledby="who-title">
        <Head id="who-title" title={who.heading} lede={who.lede} />
        <ul className={p.kinds}>
          {who.kinds.map((k) => (
            <li key={k.key}>
              <h3>
                <SignLights text={k.title} />
              </h3>
              <div className={p.kind}>
                <p>{k.body}</p>
                <ul>
                  {k.points.map((point) => (
                    <li key={point}>
                      <Tick />
                      {point}
                    </li>
                  ))}
                </ul>
                <span className={w.zig} aria-hidden="true" />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section id="how" className={t.part} aria-labelledby="how-title">
        <Head id="how-title" title={how.heading} lede={how.lede} />
        <ol className={t.steps}>
          {how.steps.map((s, i) => (
            <li key={s.title}>
              <span aria-hidden="true">{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="ready" className={t.part} aria-labelledby="ready-title">
        <Head id="ready-title" title={ready.heading} lede={ready.lede} />
        <div className={p.ledger}>
          <div>
            <h3>{ready.today.title}</h3>
            <ul>
              {ready.today.items.map((item) => (
                <li key={item}>
                  <Tick />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className={p.never}>
            <h3>{ready.never.title}</h3>
            <ul>
              {ready.never.items.map((item) => (
                <li key={item}>
                  <Cross />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="questions" className={`${t.part} ${t.faq}`} aria-labelledby="questions-title">
        <Head id="questions-title" title={faq.heading} />
        <div className={`${w.slip} ${t.questions}`}>
          {faq.items.map((item) => (
            <details key={item.question} name="partners-faq">
              <summary>{item.question}</summary>
              <p>{withTerms(item.answer)}</p>
            </details>
          ))}
          <span className={w.zig} aria-hidden="true" />
        </div>
      </section>

      <section className={`${t.part} ${t.closing}`} aria-labelledby="closing-title">
        <div className={t.closingWords}>
          <Head id="closing-title" title={closing.title} lede={closing.body} />
          <div className={t.closingKeys}>
            <a className={w.key} data-tone="black" href="#request">
              {closing.cta}
            </a>
          </div>
        </div>
        <OwnFront frame="green" className={t.closingWindow} />
        <div className={t.counter} />
      </section>
    </PartnersShell>
  );
}
