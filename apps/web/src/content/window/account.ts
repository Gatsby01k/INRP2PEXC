import type { Lang } from '../../i18n/lang.ts';
import type { Says } from './exchange.ts';

/** Account & security: who is signed in, how Bhai knows it is them, and who on their account may accept a price. */
export interface AccountWords {
  readonly title: string;
  readonly leave: string;
  readonly leaving: string;
  readonly roles: Readonly<Record<'CLIENT_ADMIN' | 'CLIENT_TRADER' | 'CLIENT_VIEWER', string>>;
  readonly me: string;
  readonly here: string;
  /** What the tick and the empty box say to somebody who cannot see them. */
  readonly box: { readonly ready: string; readonly empty: string };
  readonly email: { readonly title: string; readonly body: string };
  readonly noEmail: { readonly title: string; readonly body: string; readonly key: string };
  readonly telegram: { readonly named: string; readonly nameless: string };
  readonly app: { readonly title: string; readonly on: string; readonly off: string; readonly key: string };
  readonly prices: { readonly title: string; readonly yes: string; readonly no: string };
  readonly stays: string;
  /** What always asks for a second code, a line each. */
  readonly guard: { readonly title: string; readonly lines: readonly string[] };
  readonly accept: { readonly title: string; readonly body: string; readonly label: string; readonly app: string; readonly off: string };
  readonly sheet: { readonly over: string; readonly app: string; readonly email: readonly [title: string, body: string] };
  readonly says: { readonly noEmail: Says; readonly one: Says; readonly oneApp: Says; readonly both: Says };
}

const en: AccountWords = {
  title: 'Account & security',
  leave: 'Sign out',
  leaving: 'Signing out',
  roles: { CLIENT_ADMIN: 'Administrator', CLIENT_TRADER: 'Trader', CLIENT_VIEWER: 'Viewer' },
  me: 'How I know it’s you',
  here: 'This session',
  box: { ready: 'Ready', empty: 'Not yet' },
  email: { title: 'Email code', body: 'A code sent to {email} signs you in and can confirm changes.' },
  noEmail: { title: 'Email', body: 'You signed up with Telegram. With your email you sign in by code too, and confirm what you change from Telegram.', key: 'Add email' },
  telegram: { named: '{who} signs you in with one tap, and its codes confirm changes.', nameless: 'It signs you in with one tap, and its codes confirm changes.' },
  app: {
    title: 'Authenticator app',
    on: 'A code from your phone confirms changes. Lost the phone? Use a recovery code, or ask our desk to reset it.',
    off: 'Another way to confirm changes, with no email or message to wait for.',
    key: 'Set up',
  },
  prices: { title: 'Prices', yes: 'You can accept a price for this account.', no: 'You can see prices. Someone else on this account accepts them.' },
  stays: 'You stay signed in on this device for up to 30 days. A code for a change comes from somewhere other than where you signed in.',
  guard: { title: 'What I always ask a code for', lines: ['A new bank account or wallet', 'A withdrawal', 'Who may act for your account'] },
  accept: { title: 'Who may accept a price', body: 'Accepting one makes a deal in the name of {name}. Each change here is confirmed with a code.', label: '{name} can accept prices', app: 'authenticator on', off: 'removed' },
  sheet: {
    over: 'Account & security',
    app: 'Set up your authenticator',
    email: ['Add your email', 'It signs you in by code too, and confirms a new bank, a withdrawal or a team change you make from Telegram.'],
  },
  says: {
    noEmail: { led: 'ADD YOUR EMAIL', line: 'If that Telegram is ever gone, your email still lets you in.' },
    one: { led: 'ONE MORE WAY', line: 'Connect Telegram or an authenticator. Then nobody who gets into your inbox can change where you are paid.' },
    oneApp: { led: 'ONE MORE WAY', line: 'Set up an authenticator. Then nobody who gets into your inbox can change where you are paid.' },
    both: { led: 'I KNOW YOU', line: 'Nobody changes where you are paid without a code that only you get.' },
  },
};

const hi: AccountWords = {
  title: 'खाता और सुरक्षा',
  leave: 'साइन आउट',
  leaving: 'साइन आउट हो रहा है',
  roles: { CLIENT_ADMIN: 'एडमिन', CLIENT_TRADER: 'ट्रेडर', CLIENT_VIEWER: 'सिर्फ़ देखने वाले' },
  me: 'मैं आपको कैसे पहचानता हूँ',
  here: 'अभी इसी से',
  box: { ready: 'तैयार', empty: 'अभी नहीं' },
  email: { title: 'ईमेल का कोड', body: '{email} पर आए कोड से साइन इन होता है, और बदलाव भी पक्के हो सकते हैं।' },
  noEmail: { title: 'ईमेल', body: 'आपने Telegram से खाता खोला था। ईमेल जोड़ेंगे तो उसके कोड से भी साइन इन होगा, और Telegram से किए बदलाव भी पक्के होंगे।', key: 'ईमेल जोड़ें' },
  telegram: { named: '{who} से एक टैप में साइन इन होता है, और उसके कोड से बदलाव पक्के होते हैं।', nameless: 'इससे एक टैप में साइन इन होता है, और इसके कोड से बदलाव पक्के होते हैं।' },
  app: {
    title: 'authenticator ऐप',
    on: 'आपके फ़ोन के कोड से बदलाव पक्के होते हैं। फ़ोन खो गया? रिकवरी कोड लगाएँ, या हमारे डेस्क से इसे हटवा लें।',
    off: 'बदलाव पक्के करने का एक और तरीक़ा। न ईमेल का इंतज़ार, न मैसेज का।',
    key: 'लगाएँ',
  },
  prices: { title: 'भाव', yes: 'आप इस खाते के लिए भाव पक्का कर सकते हैं।', no: 'आप भाव देख सकते हैं। पक्का इस खाते में कोई और करता है।' },
  stays: 'इस डिवाइस पर आप 30 दिन तक साइन इन रहते हैं। बदलाव का कोड कभी वहाँ नहीं आता जहाँ से आपने साइन इन किया, हमेशा दूसरी जगह आता है।',
  guard: { title: 'इन पर मैं हमेशा कोड माँगता हूँ', lines: ['नया बैंक खाता या वॉलेट', 'USDT निकालना', 'आपके खाते से कौन सौदा करे'] },
  accept: { title: 'भाव कौन पक्का कर सकता है', body: 'भाव पक्का करते ही {name} के नाम से सौदा बनता है। यहाँ हर बदलाव कोड से पक्का होता है।', label: '{name} भाव पक्का कर सकते हैं', app: 'authenticator चालू', off: 'हटा दिए गए' },
  sheet: {
    over: 'खाता और सुरक्षा',
    app: 'authenticator लगाएँ',
    email: ['अपना ईमेल जोड़ें', 'इसके कोड से भी साइन इन होगा, और Telegram से नया बैंक जोड़ना, USDT निकालना या टीम बदलना भी पक्का होगा।'],
  },
  says: {
    noEmail: { led: 'ईमेल जोड़ लें', line: 'वह Telegram कभी न रहे, तब भी ईमेल से आप अंदर आ जाएँगे।' },
    one: { led: 'एक तरीक़ा और', line: 'Telegram या authenticator जोड़ लें। फिर कोई आपका ईमेल खोल भी ले, तो आपका पैसा कहाँ जाए, यह नहीं बदल सकता।' },
    oneApp: { led: 'एक तरीक़ा और', line: 'authenticator लगा लें। फिर कोई आपका ईमेल खोल भी ले, तो आपका पैसा कहाँ जाए, यह नहीं बदल सकता।' },
    both: { led: 'मैं आपको पहचानता हूँ', line: 'आपका पैसा कहाँ जाए, यह उस कोड के बिना नहीं बदलता जो सिर्फ़ आपको मिलता है।' },
  },
};

const hg: AccountWords = {
  title: 'Account aur security',
  leave: 'Sign out',
  leaving: 'Sign out ho raha hai',
  roles: { CLIENT_ADMIN: 'Admin', CLIENT_TRADER: 'Trader', CLIENT_VIEWER: 'Sirf dekhne wale' },
  me: 'Main aapko kaise pehchaanta hoon',
  here: 'Abhi isi se',
  box: { ready: 'Taiyaar', empty: 'Abhi nahi' },
  email: { title: 'Email ka code', body: '{email} par aaye code se sign in hota hai, aur badlaav bhi pakke ho sakte hain.' },
  noEmail: { title: 'Email', body: 'Aapne Telegram se account khola tha. Email jodenge toh uske code se bhi sign in hoga, aur Telegram se kiye badlaav bhi pakke honge.', key: 'Email jodein' },
  telegram: { named: '{who} se ek tap mein sign in hota hai, aur uske code se badlaav pakke hote hain.', nameless: 'Isse ek tap mein sign in hota hai, aur iske code se badlaav pakke hote hain.' },
  app: {
    title: 'Authenticator app',
    on: 'Aapke phone ke code se badlaav pakke hote hain. Phone kho gaya? Recovery code lagayein, ya hamare desk se ise hatwa lein.',
    off: 'Badlaav pakke karne ka ek aur tareeka. Na email ka intezaar, na message ka.',
    key: 'Lagayein',
  },
  prices: { title: 'Price', yes: 'Aap is account ke liye price pakka kar sakte hain.', no: 'Aap price dekh sakte hain. Pakka is account mein koi aur karta hai.' },
  stays: 'Is device par aap 30 din tak sign in rehte hain. Badlaav ka code kabhi wahan nahi aata jahan se aapne sign in kiya, hamesha doosri jagah aata hai.',
  guard: { title: 'In par main hamesha code maangta hoon', lines: ['Naya bank account ya wallet', 'USDT nikalna', 'Aapke account se kaun deal kare'] },
  accept: { title: 'Price kaun pakka kar sakta hai', body: 'Price pakka karte hi {name} ke naam se deal banti hai. Yahan har badlaav code se pakka hota hai.', label: '{name} price pakka kar sakte hain', app: 'authenticator chalu', off: 'hata diye gaye' },
  sheet: {
    over: 'Account aur security',
    app: 'Authenticator lagayein',
    email: ['Apna email jodein', 'Iske code se bhi sign in hoga, aur Telegram se naya bank jodna, USDT nikalna ya team badalna bhi pakka hoga.'],
  },
  says: {
    noEmail: { led: 'EMAIL JOD LEIN', line: 'Woh Telegram kabhi na rahe, tab bhi email se aap andar aa jayenge.' },
    one: { led: 'EK TAREEKA AUR', line: 'Telegram ya authenticator jod lein. Phir koi aapka email khol bhi le, toh aapka paisa kahan jaye, yeh nahi badal sakta.' },
    oneApp: { led: 'EK TAREEKA AUR', line: 'Authenticator laga lein. Phir koi aapka email khol bhi le, toh aapka paisa kahan jaye, yeh nahi badal sakta.' },
    both: { led: 'PEHCHAAN LIYA', line: 'Aapka paisa kahan jaye, yeh us code ke bina nahi badalta jo sirf aapko milta hai.' },
  },
};

export const ACCOUNT_WORDS: Record<Lang, AccountWords> = { en, hi, hg };
