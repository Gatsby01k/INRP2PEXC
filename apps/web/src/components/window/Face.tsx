import anek from '../../../../../packages/ui/fonts/AnekLatin-Variable.woff2';

/**
 * The one face these pages are set in, asked for with the page itself rather than after its styles: a link, not
 * `preload()`, which React lifts into the document's head, where the browser reads it first.
 */
export const Face = () => <link rel="preload" href={anek} as="font" type="font/woff2" crossOrigin="anonymous" />;
