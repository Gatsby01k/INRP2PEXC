import type { Lang } from '../../i18n/lang.ts';

/** What the passbook prints: a client's own deals, a line each, and what came of them month by month. */
export interface PassbookWords {
  readonly title: string;
  readonly file: string;
  /** Under the month's figure: `{month}`, and how many slips it came from. */
  readonly toBank: string;
  readonly toBankOne: string;
  readonly toWallet: string;
  readonly toWalletOne: string;
  readonly show: string;
  readonly all: string;
  readonly running: string;
  readonly finished: string;
  readonly receipt: string;
  readonly receiptOf: string;
  readonly foot: string;
  readonly more: string;
  readonly months: string;
  readonly slips: string;
  readonly slipsOne: string;
  readonly empty: { readonly title: string; readonly body: string; readonly key: string };
  readonly noneRunning: string;
  readonly noneFinished: string;
  readonly showAll: string;
  /** Beside the slip, in his light: what waits, what is held, or that all is well. */
  readonly says: {
    readonly yours: readonly [led: string, line: string];
    readonly yoursOne: readonly [led: string, line: string];
    readonly held: readonly [led: string, line: string];
    readonly running: readonly [led: string, line: string];
    readonly quiet: readonly [led: string, line: string];
  };
}

const en: PassbookWords = {
  title: 'Passbook',
  file: 'Get it as a file',
  toBank: 'came to your bank in {month}, from {count} slips',
  toBankOne: 'came to your bank in {month}, from one slip',
  toWallet: 'came to your wallet in {month}, from {count} slips',
  toWalletOne: 'came to your wallet in {month}, from one slip',
  show: 'Show',
  all: 'All',
  running: 'Running',
  finished: 'Finished',
  receipt: 'Receipt',
  receiptOf: 'Receipt for {ref}',
  foot: 'Every slip keeps both names, the UTR and the times.',
  more: 'Older deals are in the file.',
  months: 'Month by month',
  slips: '{count} slips',
  slipsOne: 'one slip',
  empty: { title: 'Your first line goes here', body: 'Sell or buy once. The deal is printed here, with its receipt.', key: 'Get a price' },
  noneRunning: 'Nothing is running.',
  noneFinished: 'Nothing is finished yet.',
  showAll: 'Show all deals',
  says: {
    yours: ['{count} WAIT ON YOU', 'Open the red ones first. Each has its own time.'],
    yoursOne: ['1 WAITS ON YOU', 'Open the red one. It has its own time.'],
    held: ['ON HOLD', '{ref} is being checked by a person. Nothing is lost, and nothing moves until they are done.'],
    running: ['{count} RUNNING', 'I am watching. You will hear from me when there is something to do.'],
    quiet: ['ALL IN ORDER', 'Every deal here is closed. Its receipt opens with one tap.'],
  },
};

const hi: PassbookWords = {
  title: 'पासबुक',
  file: 'फ़ाइल में लें',
  toBank: '{month} में {count} पर्चियों से आपके बैंक में आए',
  toBankOne: '{month} में एक पर्ची से आपके बैंक में आए',
  toWallet: '{month} में {count} पर्चियों से आपके वॉलेट में आए',
  toWalletOne: '{month} में एक पर्ची से आपके वॉलेट में आए',
  show: 'दिखाएँ',
  all: 'सारे',
  running: 'चालू',
  finished: 'पूरे',
  receipt: 'रसीद',
  receiptOf: '{ref} की रसीद',
  foot: 'हर पर्ची पर दोनों नाम, UTR और समय रहता है।',
  more: 'पुराने सौदे फ़ाइल में हैं।',
  months: 'महीने-दर-महीने',
  slips: '{count} पर्चियाँ',
  slipsOne: 'एक पर्ची',
  empty: { title: 'पहली लाइन यहाँ आएगी', body: 'एक बार बेचें या ख़रीदें। सौदा रसीद के साथ यहाँ छप जाएगा।', key: 'भाव पूछें' },
  noneRunning: 'अभी कोई सौदा चालू नहीं है।',
  noneFinished: 'अभी कोई सौदा पूरा नहीं हुआ।',
  showAll: 'सारे सौदे दिखाएँ',
  says: {
    yours: ['{count} सौदे आपके इंतज़ार में', 'पहले लाल वाले खोलें। हर एक का अपना समय है।'],
    yoursOne: ['1 सौदा आपके इंतज़ार में', 'लाल वाला खोलें। उसका अपना समय है।'],
    held: ['रुका हुआ', '{ref} को एक इंसान देख रहा है। कुछ खोया नहीं है, और जाँच तक कुछ हिलेगा नहीं।'],
    running: ['चालू सौदे: {count}', 'मैं नज़र रख रहा हूँ। कुछ करना होगा तो बता दूँगा।'],
    quiet: ['सब ठीक है', 'यहाँ हर सौदा पूरा है। रसीद एक टैप में खुलती है।'],
  },
};

const hg: PassbookWords = {
  title: 'Passbook',
  file: 'File mein lein',
  toBank: '{month} mein {count} slips se aapke bank mein aaye',
  toBankOne: '{month} mein ek slip se aapke bank mein aaye',
  toWallet: '{month} mein {count} slips se aapke wallet mein aaye',
  toWalletOne: '{month} mein ek slip se aapke wallet mein aaye',
  show: 'Dikhayein',
  all: 'Saari',
  running: 'Chalu',
  finished: 'Poori',
  receipt: 'Receipt',
  receiptOf: '{ref} ki receipt',
  foot: 'Har slip par dono naam, UTR aur time rehta hai.',
  more: 'Purani deals file mein hain.',
  months: 'Mahine ke hisaab se',
  slips: '{count} slips',
  slipsOne: 'ek slip',
  empty: { title: 'Pehli line yahan aayegi', body: 'Ek baar bechein ya kharidein. Deal receipt ke saath yahan chhap jayegi.', key: 'Rate poochein' },
  noneRunning: 'Abhi koi deal chalu nahi hai.',
  noneFinished: 'Abhi koi deal poori nahi hui.',
  showAll: 'Saari deals dikhayein',
  says: {
    yours: ['{count} DEALS AAPKI BAARI', 'Pehle laal wali kholein. Har ek ka apna time hai.'],
    yoursOne: ['1 DEAL AAPKI BAARI', 'Laal wali kholein. Uska apna time hai.'],
    held: ['RUKI HUI', '{ref} ko ek insaan dekh raha hai. Kuch khoya nahi hai, aur check tak kuch hilega nahi.'],
    running: ['DEALS CHALU: {count}', 'Main nazar rakh raha hoon. Kuch karna hoga to bata dunga.'],
    quiet: ['SAB THEEK HAI', 'Yahan har deal poori hai. Receipt ek tap mein khulti hai.'],
  },
};

export const PASSBOOK_WORDS: Record<Lang, PassbookWords> = { en, hi, hg };
