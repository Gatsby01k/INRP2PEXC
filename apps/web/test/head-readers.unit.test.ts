import { HTML_LIMITED_BOT_UA_RE } from 'next/dist/shared/lib/router/utils/html-bots.js';
import { describe, expect, it } from 'vitest';
import config from '../next.config.ts';

/**
 * Who is sent a page with its title and description already in the `<head>` (`htmlLimitedBots`). The setting replaces
 * Next's own list rather than adding to it, so a reader Next learns of with an upgrade has to be brought over by hand:
 * this says when.
 */
const readers = config.htmlLimitedBots!;

describe('the readers whose HTML is whole from its head', () => {
  it('are every one Next knows of', () => {
    const ours = new Set(readers.source.split('|'));
    expect(HTML_LIMITED_BOT_UA_RE.source.split('|').filter((name) => !ours.has(name))).toEqual([]);
    expect(readers.flags).toContain('i');
  });

  it.each([
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    'WhatsApp/2.23.20.0',
  ])('include %s', (agent) => {
    expect(readers.test(agent)).toBe(true);
  });

  it('are not a person’s browser: they are sent the page as soon as it is drawn', () => {
    for (const agent of [
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    ]) expect(readers.test(agent), agent).toBe(false);
  });
});
