import { Money, Rate } from '@inrp2p/kernel';
import { passbookRows } from '@inrp2p/portal';
import { csvDocument } from '@inrp2p/reporting';
import { formatIstDateTime, formatRate, formatUsdtHeadline } from '@inrp2p/ui/format';
import { clientContext } from '../../../server/client.ts';
import { authErrorResponse } from '../../../server/http.ts';
import { getRuntime } from '../../../server/runtime.ts';

export const dynamic = 'force-dynamic';

/**
 * The passbook as a file: every finished deal of the client who is signed in, one line each, in figures a spreadsheet
 * adds up (no signs, no separators). The session names the client, so there is nothing in the address to change.
 */
export async function GET() {
  let clientId: string;
  try {
    clientId = (await clientContext()).access.clientId;
  } catch (err) {
    return authErrorResponse(err);
  }
  const rows = await passbookRows(getRuntime().appDb, clientId);
  const csv = csvDocument(
    ['Finished (IST)', 'Number', 'Deal', 'USDT', 'Rupees per USDT', 'Rupees'],
    rows.map((r) => [
      r.closedAt ? formatIstDateTime(new Date(r.closedAt)).replace(' IST', '') : '',
      r.ref,
      r.direction === 'SELL_USDT' ? 'Sold USDT' : 'Bought USDT',
      formatUsdtHeadline(Money.parse(r.base, 'USDT'), { unit: false }).replace(/,/g, ''),
      formatRate(Rate.parse(r.clientRate, 'CLIENT')).replace(/[₹,]/g, ''),
      r.inr,
    ]),
  );
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="INRP2P-passbook.csv"',
      'cache-control': 'private, no-store',
    },
  });
}
