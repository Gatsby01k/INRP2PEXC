/**
 * The page a mistyped or retired address gets, on every host: what happened, in the robot's words, and the ways back. On
 * the public site it also offers the guides people most often came for.
 */
export const NOT_FOUND = {
  title: 'Page not found',
  eyebrow: 'Wrong turn',
  heading: 'This page isn’t here.',
  body: 'The address may be mistyped, or the page has moved. Everything on INRP2P starts from its home page.',
  home: 'Go to the home page',
  traders: 'For traders',
  guides: 'Or read a guide',
  /** The guides offered, by path; each is linked with its own headline. */
  guidePaths: ['/usdt-to-inr', '/inr-to-usdt', '/usdt-premium-india', '/is-inrp2p-safe'],
  /** On the app's and the desk's hosts, where the home page is the workspace's own. */
  back: 'Back to the start',
} as const;

/** The page a failure on our side gets, in place of the browser's bare error: what to do, and who answers. */
export const SERVER_ERROR = {
  /** The site's name, as `SITE_NAME` (a test holds them equal): the error page imports nothing else. */
  brand: 'INRP2P Exchange',
  title: 'Something went wrong',
  heading: 'That didn’t load.',
  body: 'Something went wrong on our side, not yours. Loading the page again usually brings it back.',
  retry: 'Load the page again',
  home: 'Go to the home page',
} as const;

/** The same in the window's other two languages: the browser draws this page, and picks by what the person chose. */
export const SERVER_ERROR_WORDS = {
  en: { heading: SERVER_ERROR.heading, body: SERVER_ERROR.body, retry: SERVER_ERROR.retry, home: SERVER_ERROR.home },
  hi: {
    heading: 'यह नहीं खुला।',
    body: 'गड़बड़ हमारी तरफ़ से हुई, आपकी तरफ़ से नहीं। पेज दोबारा खोलने पर आमतौर पर ठीक हो जाता है।',
    retry: 'पेज दोबारा खोलें',
    home: 'मुख्य पेज पर जाएँ',
  },
  hg: {
    heading: 'Yeh nahi khula.',
    body: 'Gadbad hamari taraf se hui, aapki taraf se nahi. Page dobara kholne par aam taur par theek ho jata hai.',
    retry: 'Page dobara kholein',
    home: 'Main page par jaayein',
  },
} as const;
