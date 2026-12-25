import type { Lang } from '../../i18n/lang.ts';

/** What the bank and wallet slip prints: where this client's money may go, and what one more needs. */
export interface BankWords {
  readonly title: string;
  readonly banks: ListWords;
  readonly upi: ListWords;
  readonly wallets: ListWords;
  readonly state: { readonly verified: string; readonly checking: string; readonly refused: string; readonly archived: string; readonly ready: string; readonly confirmed: string; readonly paused: string };
  /** The words a cheque leaf prints. */
  readonly cheque: { readonly pay: string; readonly account: string };
  /** What an account is for, on its own leaf. */
  readonly receives: string;
  readonly sends: string;
  readonly upiLimit: string;
  readonly upiLimitDay: string;
  readonly upiFirst: string;
  readonly upiConfirmed: string;
  readonly upiPaused: string;
  readonly upiRefused: string;
  readonly more: string;
  readonly archive: string;
  readonly withdraw: string;
  readonly limits: string;
  readonly copyAddress: string;
  readonly archived: string;
  /** One of these may only be added by an administrator. */
  readonly askAdmin: string;
  readonly ways: { readonly title: string; readonly upi: string; readonly imps: string; readonly neft: string; readonly rtgs: string; readonly tron: string };
  /** `bodyEmail` is for whoever came in with Telegram and has no email here yet: that Telegram is not a second way. */
  readonly lock: { readonly on: string; readonly title: string; readonly body: string; readonly bodyEmail: string; readonly key: string; readonly sheet: string };
  readonly factor: { readonly telegram: string; readonly email: string; readonly app: string; readonly or: string };
  readonly says: {
    readonly both: readonly [led: string, line: string];
    readonly sell: readonly [led: string, line: string];
    readonly buy: readonly [led: string, line: string];
    readonly none: readonly [led: string, line: string];
    readonly viewer: readonly [led: string, line: string];
  };
  readonly price: string;
}

interface ListWords {
  readonly title: string;
  readonly about: string;
  readonly add: string;
  readonly none: string;
}

const en: BankWords = {
  title: 'Bank and wallet',
  banks: { title: 'Bank accounts', about: 'Rupees from the USDT you sell come here.', add: 'Add bank account', none: 'No bank account yet.' },
  upi: { title: 'UPI IDs', about: 'Buyers pay you here by UPI, in seconds.', add: 'Add UPI ID', none: 'No UPI ID yet.' },
  wallets: { title: 'USDT wallets', about: 'The USDT you buy comes here, on TRON.', add: 'Add wallet', none: 'No wallet yet.' },
  state: { verified: 'Verified', checking: 'Being checked', refused: 'Not verified', archived: 'Archived', ready: 'Ready', confirmed: 'Confirmed', paused: 'Paused' },
  cheque: { pay: 'Pay', account: 'A/c No.' },
  receives: 'Receives USDT',
  sends: 'Sends USDT',
  upiLimit: '{payment} a payment',
  upiLimitDay: '{payment} a payment, {day} a day',
  upiFirst: 'Up to {first} until your first deal to it is confirmed, then {payment} a payment.',
  upiConfirmed: 'A deal confirmed it is yours. Your own limits apply.',
  upiPaused: 'A buyer’s UPI app showed another name. It waits for a check; buyers pay your bank account meanwhile.',
  upiRefused: 'Not verified. Add another one.',
  more: 'More for {name}',
  archive: 'Archive',
  withdraw: 'Withdraw',
  limits: 'Change limits',
  copyAddress: 'address of {name}',
  archived: 'Archived',
  askAdmin: 'An administrator of {name} adds it.',
  ways: { title: 'How the money moves', upi: 'in seconds, up to ₹1,00,000', imps: 'at once, at any hour', neft: 'usually within the hour', rtgs: 'from ₹2,00,000', tron: 'to your own wallet' },
  lock: {
    on: 'Nobody changes this page with one password. Each change asks for a code from {ways}, and every administrator is told.',
    title: 'Add a second way to confirm',
    body: 'Telegram or an authenticator app. It takes a minute and guards where your money goes.',
    bodyEmail: 'Your email or an authenticator app. It takes a minute and guards where your money goes.',
    key: 'Set up',
    sheet: 'A second way to confirm',
  },
  factor: { telegram: 'your Telegram', email: 'your email', app: 'your authenticator', or: 'or' },
  says: {
    both: ['ALL SET', 'Sell, and rupees go to your bank. Buy, and USDT goes to your wallet.'],
    sell: ['READY TO SELL', 'To buy as well, add a TRC20 wallet.'],
    buy: ['READY TO BUY', 'To sell as well, add a bank account.'],
    none: ['WHERE DO I PAY?', 'Add a bank account to sell USDT, or a wallet to buy it.'],
    viewer: ['NOT SET UP YET', 'An administrator of your account adds these. Then ask me for a price.'],
  },
  price: 'Get a price',
};

const hi: BankWords = {
  title: 'बैंक और वॉलेट',
  banks: { title: 'बैंक खाते', about: 'आपके बेचे USDT के रुपये यहाँ आते हैं।', add: 'बैंक खाता जोड़ें', none: 'अभी कोई बैंक खाता नहीं है।' },
  upi: { title: 'आपके UPI ID', about: 'ख़रीदार आपको यहाँ UPI से कुछ सेकंड में पैसे भेजते हैं।', add: 'UPI ID जोड़ें', none: 'अभी कोई UPI ID नहीं है।' },
  wallets: { title: 'USDT वॉलेट', about: 'आपके ख़रीदे USDT यहाँ आते हैं, TRON पर।', add: 'वॉलेट जोड़ें', none: 'अभी कोई वॉलेट नहीं है।' },
  state: { verified: 'जाँचा हुआ', checking: 'जाँच चल रही है', refused: 'जाँच में नहीं निकला', archived: 'हटाया हुआ', ready: 'तैयार', confirmed: 'पक्का', paused: 'रुका हुआ' },
  cheque: { pay: 'अदा करें', account: 'खाता सं.' },
  receives: 'USDT यहाँ आते हैं',
  sends: 'USDT यहाँ से जाते हैं',
  upiLimit: 'एक बार में {payment}',
  upiLimitDay: 'एक बार में {payment}, दिन में {day}',
  upiFirst: 'पहला सौदा पक्का होने तक {first}, फिर एक बार में {payment}।',
  upiConfirmed: 'एक सौदे से पक्का हो गया कि यह आपकी है। आपकी अपनी सीमा लागू है।',
  upiPaused: 'एक ख़रीदार के UPI ऐप में दूसरा नाम दिखा। जाँच तक यह रुकी है; ख़रीदार आपके बैंक खाते में भेजेंगे।',
  upiRefused: 'जाँच में नहीं निकली। दूसरी जोड़ें।',
  more: '{name} के लिए और',
  archive: 'हटाएँ',
  withdraw: 'वापस लें',
  limits: 'सीमा बदलें',
  copyAddress: '{name} का पता',
  archived: 'हटाए हुए',
  askAdmin: '{name} के एडमिन इसे जोड़ते हैं।',
  ways: { title: 'पैसे कैसे चलते हैं', upi: 'कुछ सेकंड में, ₹1,00,000 तक', imps: 'तुरंत, किसी भी समय', neft: 'अक्सर एक घंटे में', rtgs: '₹2,00,000 से ऊपर', tron: 'आपके अपने वॉलेट में' },
  lock: {
    on: 'यह पन्ना सिर्फ़ एक पासवर्ड से नहीं बदलता। हर बदलाव पर {ways} से कोड माँगा जाता है, और हर एडमिन को ख़बर जाती है।',
    title: 'पक्का करने का दूसरा तरीक़ा जोड़ें',
    body: 'Telegram या authenticator ऐप। एक मिनट लगता है, और आपका पैसा कहाँ जाए, इसकी रखवाली करता है।',
    bodyEmail: 'आपका ईमेल या authenticator ऐप। एक मिनट लगता है, और आपका पैसा कहाँ जाए, इसकी रखवाली करता है।',
    key: 'जोड़ें',
    sheet: 'पक्का करने का दूसरा तरीक़ा',
  },
  factor: { telegram: 'आपके Telegram', email: 'आपके ईमेल', app: 'आपके authenticator', or: 'या' },
  says: {
    both: ['सब तैयार है', 'बेचेंगे तो रुपये बैंक में, ख़रीदेंगे तो USDT वॉलेट में।'],
    sell: ['बेचने के लिए तैयार', 'ख़रीदना भी हो तो TRC20 वॉलेट जोड़ें।'],
    buy: ['ख़रीदने के लिए तैयार', 'बेचना भी हो तो बैंक खाता जोड़ें।'],
    none: ['पैसे कहाँ भेजूँ?', 'USDT बेचने के लिए बैंक खाता जोड़ें, ख़रीदने के लिए वॉलेट।'],
    viewer: ['अभी कुछ जुड़ा नहीं है', 'आपके खाते के एडमिन इन्हें जोड़ते हैं। फिर मुझसे भाव पूछें।'],
  },
  price: 'भाव पूछें',
};

const hg: BankWords = {
  title: 'Bank aur wallet',
  banks: { title: 'Bank accounts', about: 'Aapke beche USDT ke rupaye yahan aate hain.', add: 'Bank account jodein', none: 'Abhi koi bank account nahi hai.' },
  upi: { title: 'UPI IDs', about: 'Kharidaar aapko yahan UPI se kuch second mein paise bhejte hain.', add: 'UPI ID jodein', none: 'Abhi koi UPI ID nahi hai.' },
  wallets: { title: 'USDT wallets', about: 'Aapke kharide USDT yahan aate hain, TRON par.', add: 'Wallet jodein', none: 'Abhi koi wallet nahi hai.' },
  state: { verified: 'Verified', checking: 'Check chal raha hai', refused: 'Verify nahi hua', archived: 'Hataya hua', ready: 'Taiyaar', confirmed: 'Pakka', paused: 'Ruka hua' },
  cheque: { pay: 'Pay', account: 'A/c No.' },
  receives: 'USDT yahan aate hain',
  sends: 'USDT yahan se jaate hain',
  upiLimit: 'Ek baar mein {payment}',
  upiLimitDay: 'Ek baar mein {payment}, din mein {day}',
  upiFirst: 'Pehli deal pakki hone tak {first}, phir ek baar mein {payment}.',
  upiConfirmed: 'Ek deal se pakka ho gaya ki yeh aapki hai. Aapki apni limit chalegi.',
  upiPaused: 'Ek kharidaar ke UPI app mein doosra naam dikha. Check tak yeh ruki hai; kharidaar aapke bank account mein bhejenge.',
  upiRefused: 'Verify nahi hui. Doosri jodein.',
  more: '{name} ke liye aur',
  archive: 'Hatayein',
  withdraw: 'Wapas lein',
  limits: 'Limit badlein',
  copyAddress: '{name} ka address',
  archived: 'Hataye hue',
  askAdmin: '{name} ke admin ise jodte hain.',
  ways: { title: 'Paise kaise chalte hain', upi: 'kuch second mein, ₹1,00,000 tak', imps: 'turant, kisi bhi samay', neft: 'aksar ek ghante mein', rtgs: '₹2,00,000 se upar', tron: 'aapke apne wallet mein' },
  lock: {
    on: 'Yeh page sirf ek password se nahi badalta. Har badlaav par {ways} se code maanga jaata hai, aur har admin ko khabar jaati hai.',
    title: 'Pakka karne ka doosra tareeka jodein',
    body: 'Telegram ya authenticator app. Ek minute lagta hai, aur aapka paisa kahan jaye, iski rakhwali karta hai.',
    bodyEmail: 'Aapka email ya authenticator app. Ek minute lagta hai, aur aapka paisa kahan jaye, iski rakhwali karta hai.',
    key: 'Jodein',
    sheet: 'Pakka karne ka doosra tareeka',
  },
  factor: { telegram: 'aapke Telegram', email: 'aapke email', app: 'aapke authenticator', or: 'ya' },
  says: {
    both: ['SAB TAIYAAR', 'Bechenge to rupaye bank mein, kharidenge to USDT wallet mein.'],
    sell: ['BECHNE KO TAIYAAR', 'Kharidna bhi ho to TRC20 wallet jodein.'],
    buy: ['KHARIDNE KO TAIYAAR', 'Bechna bhi ho to bank account jodein.'],
    none: ['PAISE KAHAN BHEJUN?', 'USDT bechne ke liye bank account jodein, kharidne ke liye wallet.'],
    viewer: ['ABHI KUCH JUDA NAHI', 'Aapke account ke admin inhe jodte hain. Phir mujhse rate poochein.'],
  },
  price: 'Rate poochein',
};

export const BANK_WORDS: Record<Lang, BankWords> = { en, hi, hg };
