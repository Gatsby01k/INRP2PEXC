import { headers } from 'next/headers';
import { type OverDollar, PREMIUM_LICENSE_URL, premiumRecord } from '../../server/premium.ts';
import { getRuntime } from '../../server/runtime.ts';
import { PREMIUM_PAGE_PATH, surfaceForHost } from '../../server/surface.ts';
import { publicOrigin } from '../../server/site.ts';

export const dynamic = 'force-dynamic';

/** A micro-rupee figure as a plain decimal with four places, the way a spreadsheet reads it. */
const four = (micro: bigint): string => {
  const tenThousandths = (micro + 50n) / 100n;
  return `${tenThousandths / 10_000n}.${(tenThousandths % 10_000n).toString().padStart(4, '0')}`;
};
const percent = (hundredths: bigint): string => {
  const abs = hundredths < 0n ? -hundredths : hundredths;
  return `${hundredths < 0n ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
};

/** A market's cell: empty on a day it was not read, which a spreadsheet leaves out of its sums. */
const cell = (market: OverDollar | null, figure: (m: OverDollar) => string): string => (market ? figure(market) : '');

/** The file's columns, in their order: the day, one USDT on each market and one dollar in rupees, and each premium. */
const COLUMNS = ['date_ist', 'p2p_usdt_inr', 'exchanges_usdt_inr', 'ecb_usd_inr', 'ecb_date', 'p2p_premium_percent', 'exchanges_premium_percent'] as const;

/**
 * `/usdt-premium-india.csv`: India's USDT premium day by day, as the premium page shows it — each day's average, in
 * India's time, of USDT/INR on the P2P market and on the exchanges (ADR 0053 §8), the ECB's dollar in rupees published
 * for that day, and the premium of each market over it. For anyone who cites the figures: a journalist, an analyst, a
 * spreadsheet. It goes back to the first day on record, however long ago, and its last row is today so far.
 *
 * Only the public host answers. Without a dollar to measure against, or without a part of the record, there is nothing to
 * publish, and it says so with a 503 rather than a file that looks like a quiet market or a younger record.
 */
export async function GET() {
  const surface = surfaceForHost((await headers()).get('host'), getRuntime().hosts);
  if (surface !== 'PUBLIC') return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

  const days = await premiumRecord();
  if (!days) {
    return new Response('The premium cannot be read right now.\n', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '600' } });
  }
  const origin = await publicOrigin();
  const price = (m: OverDollar) => four(m.micro);
  const premium = (m: OverDollar) => percent(m.hundredths);
  const rows = days.map((d) =>
    [d.day, cell(d.p2p, price), cell(d.exchanges, price), four(d.dollar.micro), d.dollar.date, cell(d.p2p, premium), cell(d.exchanges, premium)].join(','),
  );
  const body = [COLUMNS.join(','), ...rows, ''].join('\n');
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'inline; filename="india-usdt-premium.csv"',
      // The file carries its terms with it, and where it comes from: a CSV has no room for either inside.
      link: `<${PREMIUM_LICENSE_URL}>; rel="license", <${origin}${PREMIUM_PAGE_PATH}>; rel="describedby"`,
      'cache-control': 'public, max-age=600, s-maxage=600',
    },
  });
}
