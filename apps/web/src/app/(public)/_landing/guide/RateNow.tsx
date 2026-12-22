import type { Direction } from '@inrp2p/kernel';
import { Rate } from '@inrp2p/kernel';
import { formatIstDateTime, formatRate, groupDigits, groupRupees } from '@inrp2p/ui/format';
import { GUIDES, RATE_TABLE } from '../../../../content/site.ts';
import { HOME_WORDS } from '../../../../content/window/home.ts';
import { marketReading } from '../../../../server/market.ts';
import { MarketNow } from './MarketNow.tsx';
import g from './guide.module.css';

/** A whole number of minor units as a decimal with two places, grouped as its currency is (D-11: no Intl, no floating point). */
function decimal2(hundredths: bigint, group: (digits: string) => string): string {
  const whole = hundredths / 100n;
  const cents = (hundredths % 100n).toString().padStart(2, '0');
  return `${group(whole.toString())}.${cents}`;
}

/** Rupees, to the paisa, that `usdt` whole USDT come to at `rateMicro` micro-rupees per USDT. */
const rupeesFor = (usdt: number, rateMicro: bigint): string => `₹${decimal2((BigInt(usdt) * rateMicro + 5_000n) / 10_000n, groupRupees)}`;

/** USDT, to the cent, that `inr` whole rupees buy at `rateMicro` micro-rupees per USDT. */
const usdtFor = (inr: number, rateMicro: bigint): string => `${decimal2((BigInt(inr) * 100_000_000n + rateMicro / 2n) / rateMicro, groupDigits)} USDT`;

/** The rate of a direction as the reading has it, or null. */
export function rateOf(direction: Direction, reading: Awaited<ReturnType<typeof marketReading>>): Rate<'REFERENCE'> | null {
  const value = reading?.[direction];
  if (!value) return null;
  try {
    return Rate.parse(value, 'REFERENCE');
  } catch {
    return null;
  }
}

/**
 * First on a rate guide's slip: the market's rate as the page was opened, in the HTML itself — the figure the search was
 * for, readable before any script runs (`MarketNow` keeps it current after). Without a fresh reference the slip says who
 * tells the price, in the home page's words.
 */
export async function RateLine({ direction }: { direction: Direction }) {
  const reading = await marketReading();
  if (!reading || !rateOf(direction, reading)) {
    const { noRate, noRateNote } = HOME_WORDS.en.hero;
    return (
      <p className={g.unknown}>
        <b>{noRate}</b> <span>{noRateNote}</span>
      </p>
    );
  }
  const { SELL_USDT, BUY_USDT, trail, at } = reading;
  return <MarketNow direction={direction} initial={{ SELL_USDT, BUY_USDT, trail }} at={at.toISOString()} />;
}

/**
 * A rate guide's table: the amounts people search for ("100 USDT to INR") at the market's rate now, as a real table so
 * it reads the same to a person, a screen reader and a search engine. Absent without a fresh reference.
 */
export async function RateTable({ direction }: { direction: Direction }) {
  const reading = await marketReading();
  const rate = rateOf(direction, reading);
  if (!reading || !rate) return null;
  const copy = GUIDES.table[direction];
  const rows = RATE_TABLE[direction].map((amount) =>
    direction === 'SELL_USDT'
      ? { from: `${groupDigits(String(amount))} USDT`, to: rupeesFor(amount, rate.micro) }
      : { from: `₹${groupRupees(String(amount))}`, to: usdtFor(amount, rate.micro) },
  );
  return (
    <section className={g.part} aria-labelledby="guide-table">
      <h2 id="guide-table">{copy.title}</h2>
      <table className={g.table}>
        <caption>
          {formatRate(rate, { unit: true })} · {formatIstDateTime(reading.at)}
        </caption>
        <thead>
          <tr>
            <th scope="col">{copy.from}</th>
            <th scope="col">{copy.to}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.from}>
              <th scope="row">{row.from}</th>
              <td>{row.to}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={g.fine}>{GUIDES.table.note}</p>
    </section>
  );
}
