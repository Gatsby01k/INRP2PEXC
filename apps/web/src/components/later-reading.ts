/** The market as somebody was given it: when it was read, by the server's clock (ISO, in UTC), beside what was read. */
interface Reading {
  readonly at?: string;
}
type Dated<T> = T & { readonly at: string };

const dated = <T extends Reading>(reading: T | null): reading is Dated<T> => Boolean(reading?.at);

/**
 * The later of two readings of the market: the one a page was drawn with, and the one its browser has been given since.
 *
 * An answer of `/api/market-rate` is kept at the edge for minutes, so the first one a page gets is usually older than the
 * page. Taken as it comes, it puts an earlier price beside the one already printed: the sign over the window says one
 * rate and the slip under it another. A page keeps to its own reading until there is a later one.
 */
export const laterReading = <T extends Reading>(opened: NoInfer<Dated<T>>, given: T | null): Dated<T> => (dated(given) && given.at > opened.at ? given : opened);
