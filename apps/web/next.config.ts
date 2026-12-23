import type { NextConfig } from 'next';

/**
 * The readers whose HTML must have the title and the description in its `<head>`. For everyone else Next sends the page
 * first and those after it, in the body, where only a script moves them; an assistant's crawler runs none. This replaces
 * Next's own list (`HTML_LIMITED_BOT_UA_RE`), so it starts with the whole of it (`test/head-readers.unit.test.ts`) and adds
 * Google's page crawler and the assistants'.
 */
const HEAD_READERS =
  /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Googlebot|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|PerplexityBot|Perplexity-User|CCBot/i;

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: [
    '@inrp2p/kernel', '@inrp2p/db', '@inrp2p/audit', '@inrp2p/identity', '@inrp2p/commands', '@inrp2p/ui', '@inrp2p/desk',
    '@inrp2p/settlement', '@inrp2p/quotes', '@inrp2p/clients', '@inrp2p/pricing', '@inrp2p/routes',
    '@inrp2p/treasury', '@inrp2p/trades', '@inrp2p/adapters', '@inrp2p/outbox', '@inrp2p/ledger',
  ],
  serverExternalPackages: ['pg', 'graphile-worker'],
  typescript: { tsconfigPath: './tsconfig.json' },
  htmlLimitedBots: HEAD_READERS,
  experimental: {
    // ADR 0023: a receipt attached in a deal's chat is up to 3 MB; the command checks the bytes, this only lets them in.
    serverActions: { bodySizeLimit: '4mb' },
    // Stylesheets are cut by which pages use them together. The default merges freely to save requests, and the home
    // page shipped the workspace's, the desk's and /traders' styles with its own: 384 KB of CSS, two thirds of it
    // unused, all of it read before the first paint. Here a request is worth 12 KB of styles nobody uses: the home page
    // takes 50 KB in three files, and the exchange 138 KB in thirteen, without the trader's papers it had at 30 KB. Lower
    // still, a page asks for more files than it saves in bytes, and its largest paint comes later on a slow line.
    cssChunking: { type: 'graph', requestCost: 12000 },
  },
};

export default config;
