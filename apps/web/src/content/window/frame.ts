import type { Lang } from '../../i18n/lang.ts';

/** What the app's frame says around a window page: its sections, the language key, the way back. */
export interface FrameWords {
  /** The sections, by address: the full name in the list beside Bhai's window, and the one word a bar has room for. */
  readonly nav: Readonly<Record<string, readonly [string, string]>>;
  readonly sections: string;
  readonly language: string;
  readonly back: string;
  readonly close: string;
  readonly askBhai: string;
  readonly askPlaceholder: string;
  readonly send: string;
  /** The recent deals beside the slip, and the way to all of them. */
  readonly passbook: string;
  readonly allDeals: string;
  /** A finished deal, and one that is running or did not happen: nothing is sold before it is. */
  readonly sold: string;
  readonly bought: string;
  readonly sale: string;
  readonly purchase: string;
  /** The word inside the ink stamp of a finished deal. */
  readonly paid: string;
  /** Beside a deal that is still running, on hold, or did not happen. */
  readonly open: string;
  readonly yourMove: string;
  readonly held: string;
  readonly cancelled: string;
  readonly returned: string;
  /** Where the rate is not known yet, on the board over the window. */
  readonly rateBoard: string;
  /** The deal waiting in the bar (`_workspace/LiveDeal.tsx`). */
  readonly live: LiveWords;
  /** The way in to the game while a request or a deal waits (`_play/PlayStrip.tsx`). */
  readonly play: { readonly wait: string; readonly best: string; readonly go: string; readonly opening: string; readonly failed: string; readonly again: string };
}

export interface LiveWords {
  /** The move, by the server's own few words for it (`server/live-deal.ts`). */
  readonly moves: Readonly<Record<string, string>>;
  /** The whole of it in one line, for a screen reader and the pointer. */
  readonly line: string;
  readonly left: string;
  readonly more: string;
}

const en: FrameWords = {
  nav: {
    '/exchange': ['Sell and buy', 'Sell'],
    '/history': ['Passbook', 'Passbook'],
    '/destinations': ['Bank and wallet', 'Bank'],
    '/traders': ['Traders', 'Traders'],
    '/traders/orders': ['Orders', 'Orders'],
    '/traders/reserve': ['Reserve', 'Reserve'],
    '/desk': ['My desk', 'My desk'],
    '/desks': ['Desks', 'Desks'],
    '/open-account': ['Open account', 'Account'],
  },
  sections: 'Sections',
  language: 'Language',
  back: 'Back',
  close: 'Close',
  askBhai: 'Ask Bhai',
  askPlaceholder: 'Ask Bhai anything',
  send: 'Send',
  passbook: 'Passbook',
  allDeals: 'All deals',
  sold: 'Sold {amount} USDT',
  bought: 'Bought {amount} USDT',
  sale: 'Sell {amount} USDT',
  purchase: 'Buy {amount} USDT',
  paid: 'PAID',
  open: 'running',
  yourMove: 'your move',
  held: 'on hold',
  cancelled: 'cancelled',
  returned: 'returned',
  rateBoard: 'Today’s market rate',
  play: { wait: 'While you wait', best: 'Your best {runs}', go: 'Play', opening: 'Opening the game', failed: 'Didn’t load', again: 'Try again' },
  live: {
    moves: { 'send USDT': 'send USDT', 'pay INR': 'pay INR', 'confirm the INR': 'confirm the INR', 'new order': 'new order' },
    line: 'Your move: {move} on {ref}',
    left: '{time} left',
    more: 'and {count} more waiting on you',
  },
};

const hi: FrameWords = {
  nav: {
    '/exchange': ['बेचें और ख़रीदें', 'बेचें'],
    '/history': ['पासबुक', 'पासबुक'],
    '/destinations': ['बैंक और वॉलेट', 'बैंक'],
    '/traders': ['ट्रेडर', 'ट्रेडर'],
    '/traders/orders': ['ऑर्डर', 'ऑर्डर'],
    '/traders/reserve': ['रिज़र्व', 'रिज़र्व'],
    '/desk': ['मेरा डेस्क', 'मेरा डेस्क'],
    '/desks': ['डेस्क', 'डेस्क'],
    '/open-account': ['खाता खोलें', 'खाता'],
  },
  sections: 'हिस्से',
  language: 'भाषा',
  back: 'वापस',
  close: 'बंद करें',
  askBhai: 'भाई से पूछें',
  askPlaceholder: 'भाई से कुछ भी पूछें',
  send: 'भेजें',
  passbook: 'पासबुक',
  allDeals: 'सारे सौदे',
  sold: '{amount} USDT बेचे',
  bought: '{amount} USDT ख़रीदे',
  sale: '{amount} USDT की बिक्री',
  purchase: '{amount} USDT की ख़रीद',
  paid: 'PAID',
  open: 'चालू है',
  yourMove: 'आपकी बारी',
  held: 'रुका हुआ',
  cancelled: 'रद्द',
  returned: 'वापस मिला',
  rateBoard: 'आज का बाज़ार भाव',
  play: { wait: 'इंतज़ार के बीच', best: 'आपका बेस्ट {runs}', go: 'खेलें', opening: 'गेम खुल रहा है', failed: 'नहीं खुला', again: 'फिर कोशिश करें' },
  live: {
    moves: { 'send USDT': 'USDT भेजें', 'pay INR': 'पैसे भेजें', 'confirm the INR': 'बैंक देखें', 'new order': 'नया ऑर्डर' },
    line: 'आपकी बारी: {ref}, {move}',
    left: '{time} बाकी',
    more: 'और {count} आपके इंतज़ार में',
  },
};

const hg: FrameWords = {
  nav: {
    '/exchange': ['Bechein aur kharidein', 'Bechein'],
    '/history': ['Passbook', 'Passbook'],
    '/destinations': ['Bank aur wallet', 'Bank'],
    '/traders': ['Traders', 'Traders'],
    '/traders/orders': ['Orders', 'Orders'],
    '/traders/reserve': ['Reserve', 'Reserve'],
    '/desk': ['Mera desk', 'Mera desk'],
    '/desks': ['Desks', 'Desks'],
    '/open-account': ['Account kholein', 'Account'],
  },
  sections: 'Sections',
  language: 'Bhasha',
  back: 'Wapas',
  close: 'Band karein',
  askBhai: 'Bhai se poochein',
  askPlaceholder: 'Bhai se kuch bhi poochein',
  send: 'Bhejein',
  passbook: 'Passbook',
  allDeals: 'Saari deals',
  sold: '{amount} USDT beche',
  bought: '{amount} USDT kharide',
  sale: '{amount} USDT ki bikri',
  purchase: '{amount} USDT ki kharid',
  paid: 'PAID',
  open: 'chalu hai',
  yourMove: 'aapki baari',
  held: 'ruka hua',
  cancelled: 'cancel',
  returned: 'wapas mila',
  rateBoard: 'Aaj ka market rate',
  play: { wait: 'Wait ke beech', best: 'Aapka best {runs}', go: 'Khelein', opening: 'Game khul raha hai', failed: 'Nahi khula', again: 'Phir try karein' },
  live: {
    moves: { 'send USDT': 'USDT bhejein', 'pay INR': 'paise bhejein', 'confirm the INR': 'bank dekhein', 'new order': 'naya order' },
    line: 'Aapki baari: {ref}, {move}',
    left: '{time} baaki',
    more: 'aur {count} aapke intezaar mein',
  },
};

export const FRAME_WORDS: Record<Lang, FrameWords> = { en, hi, hg };
