import mark from '../../../../../brand/inrp2p-mark.png';
import { ABOUT_WORDS, GAME_PAGE_PATH, GUIDES, OWN_ACCOUNTS, SITE_NAME, type SitePage, TAGLINE, TELEGRAM, pageForPath, plainTerms, telegramUrl } from '../../content/site.ts';
import { PREMIUM_LICENSE_URL } from '../../server/premium.ts';
import { publicOrigin, requestNonce } from '../../server/site.ts';
import { PREMIUM_CSV_PATH } from '../../server/surface.ts';
import arjunFace from './_landing/about/arjun.webp';

/** A question the page answers, as the page shows it. */
export interface PageQuestion {
  readonly question: string;
  readonly answer: string;
}

/**
 * The one inline script a public page serves: what the page is, for a search engine and an assistant.
 *
 * `questions` and `lang` are for the home page, whose words are kept in three languages beside the site's own
 * (`content/window/home.ts`): it says which it was drawn in, so what is marked up is what is on the page.
 *
 * `read` is when the market's figures on the page were read, on a page that prints them: that is when it last changed.
 * `since` is the first day of the figures it publishes as data (`YYYY-MM-DD`).
 */
export async function StructuredData({ page, questions, lang, read, since }: { page: SitePage; questions?: readonly PageQuestion[]; lang?: string; read?: Date | undefined; since?: string | undefined }) {
  const [origin, nonce] = await Promise.all([publicOrigin(), requestNonce()]);
  const html = structuredData(page, origin, questions ?? page.faq ?? [], lang ?? page.lang ?? 'en-IN', read, since);
  return <script type="application/ld+json" {...(nonce ? { nonce } : {})} dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * Structured data for one page.
 *
 * Organization, WebSite and WebPage — the three that describe what this is — and nothing that would require a
 * number. No `aggregateRating`, no `review`, no `offers`, no `priceRange`: every one of those would be a figure
 * we invented, which is exactly what PRODUCT §7.4 forbids. A price exists only inside a quote issued to a
 * client, so there is nothing here to mark up as one. The market's rate is in the words of the answers, with its time.
 */
function structuredData(page: SitePage, origin: string, questions: readonly PageQuestion[], lang: string, read: Date | undefined, since: string | undefined): string {
  const url = `${origin}${page.path === '/' ? '' : page.path}`;
  const graph: unknown[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}#organization`,
      name: SITE_NAME,
      alternateName: 'INRP2P',
      url: origin,
      // The supplied mark, square, as a search engine's knowledge panel and an assistant's answer show the brand.
      logo: { '@type': 'ImageObject', url: `${origin}${mark.src}`, width: mark.width, height: mark.height },
      slogan: TAGLINE,
      // Every account INRP2P runs: Telegram's channels and the CEO, the two YouTube channels, the LinkedIn page.
      sameAs: OWN_ACCOUNTS.map((a) => a.url),
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', url: telegramUrl(TELEGRAM.ceo.handle), areaServed: 'IN' },
    },
    // The names people type for us, in the order we would rather be called: a search for "inr p2p" is often for this site.
    { '@type': 'WebSite', '@id': `${origin}#website`, name: SITE_NAME, alternateName: ['INRP2P', 'INR P2P'], url: origin, publisher: { '@id': `${origin}#organization` }, inLanguage: 'en-IN' },
    {
      '@type': page.about ? 'AboutPage' : 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: plainTerms(page.title),
      description: plainTerms(page.description),
      ...(read ? { dateModified: read.toISOString() } : {}),
      inLanguage: lang,
      isPartOf: { '@id': `${origin}#website` },
      // Whose words these are, as the page itself says under its article. INRP2P writes them, so no person is named.
      author: { '@id': `${origin}#organization` },
      publisher: { '@id': `${origin}#organization` },
      // A page about the game is about the game; every other page is about the exchange.
      about: { '@id': page.game ? `${origin}${GAME_PAGE_PATH}#game` : `${origin}#organization` },
      ...(page.about ? { mainEntity: { '@id': `${origin}#organization` } } : {}),
    },
  ];
  // Whoever the page about INRP2P shows with a name and a photograph, as it shows them.
  if (page.about) {
    const { arjun } = ABOUT_WORDS.answers;
    graph.push({
      '@type': 'Person',
      '@id': `${url}#arjun`,
      name: arjun.name,
      jobTitle: arjun.role,
      worksFor: { '@id': `${origin}#organization` },
      workLocation: { '@type': 'Place', name: arjun.city },
      image: { '@type': 'ImageObject', url: `${origin}${arjunFace.src}`, width: arjunFace.width, height: arjunFace.height },
      sameAs: [telegramUrl(TELEGRAM.director.handle)],
    });
  }
  if (page.path !== '/') {
    // A page under another (a match's, under the game's) says so: the site, its parent, itself.
    const trail = [{ name: SITE_NAME, item: origin }, ...(page.parent ? [{ name: page.parent.name, item: `${origin}${page.parent.path}` }] : []), { name: plainTerms(page.h1), item: url }];
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((step, i) => ({ '@type': 'ListItem', position: i + 1, ...step })),
    });
  }
  // SuperCricket (ADR 0051), on every page about it: what it is, where it is played, that it costs nothing. One node with
  // one id, so the game's page, a match's and the Hinglish guide all describe the same thing. No rating and no offer:
  // either would be a figure we invented.
  if (page.game) {
    const game = pageForPath(GAME_PAGE_PATH);
    graph.push({
      '@type': 'VideoGame',
      '@id': `${origin}${GAME_PAGE_PATH}#game`,
      name: 'SuperCricket',
      url: `${origin}${GAME_PAGE_PATH}`,
      ...(game ? { description: game.description } : {}),
      genre: 'Cricket',
      gamePlatform: 'Web browser',
      applicationCategory: 'Game',
      operatingSystem: 'Any',
      playMode: 'SinglePlayer',
      isAccessibleForFree: true,
      inLanguage: 'en-IN',
      publisher: { '@id': `${origin}#organization` },
    });
  }
  // The premium page publishes a dataset: what it measures, how, and where to download it. Described, not quoted — the
  // figures themselves are on the page and in the CSV, and a description that held them would be stale in minutes.
  if (page.premium) {
    graph.push({
      '@type': 'Dataset',
      '@id': `${url}#dataset`,
      name: GUIDES.premium.dataset.name,
      description: GUIDES.premium.dataset.description,
      url,
      // Named in full rather than by reference alone: a dataset's creator is read on its own by dataset search.
      creator: { '@type': 'Organization', '@id': `${origin}#organization`, name: SITE_NAME, url: origin },
      isAccessibleForFree: true,
      // The licence the page states and links (`rel="license"`): free to use, with a link back.
      license: PREMIUM_LICENSE_URL,
      spatialCoverage: { '@type': 'Place', name: 'India' },
      // From its first day on, with no end: the file has every day up to the one it is asked for.
      ...(since ? { temporalCoverage: `${since}/..` } : {}),
      variableMeasured: [
        { '@type': 'PropertyValue', name: 'USDT/INR on India’s P2P market, day average (IST)', unitCode: 'INR' },
        { '@type': 'PropertyValue', name: 'USDT/INR on Indian exchanges, day average (IST)', unitCode: 'INR' },
        { '@type': 'PropertyValue', name: 'USD/INR, ECB reference rate', unitCode: 'INR' },
        { '@type': 'PropertyValue', name: 'Premium of USDT over USD on P2P', unitText: 'percent' },
        { '@type': 'PropertyValue', name: 'Premium of USDT over USD on exchanges', unitText: 'percent' },
      ],
      measurementTechnique: GUIDES.premium.method,
      distribution: [{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${origin}${PREMIUM_CSV_PATH}` }],
    });
  }
  // The questions the page answers, as the page shows them.
  if (questions.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: questions.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: plainTerms(q.answer) } })),
    });
  }
  // JSON.stringify escapes nothing that matters inside a JSON-LD script except `<`, which would end the element.
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c');
}
