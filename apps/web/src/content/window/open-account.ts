import type { Lang } from '../../i18n/lang.ts';

/** Opening an account (`/open-account`): whose it is, its name, and what comes after. */
export interface OpenWords {
  readonly title: string;
  readonly lede: string;
  readonly whose: string;
  readonly kinds: Readonly<Record<'INDIVIDUAL' | 'COMPANY', readonly [label: string, detail: string]>>;
  /** The name's own label and an example of it, for a person and for a company. */
  readonly name: Readonly<Record<'INDIVIDUAL' | 'COMPANY', readonly [label: string, like: string]>>;
  /** Under the name: who will run the account. */
  readonly you: string;
  readonly key: string;
  readonly busy: string;
  /** The slip that somebody's team left for this person. */
  readonly invited: {
    readonly title: string;
    readonly as: Readonly<Record<'ADMIN' | 'OPERATOR', string>>;
    readonly key: string;
    readonly note: string;
    readonly or: string;
  };
  /** `email` stands for the first line where somebody came in with Telegram and has no email here yet: that Telegram is not a second way. */
  readonly next: { readonly title: string; readonly lines: readonly (readonly [string, string])[]; readonly email: readonly [string, string] };
  /** For the same person: the account they opened by email before, which this Telegram can sign in to as well. */
  readonly known: { readonly key: string; readonly title: string; readonly body: string };
  readonly trader: { readonly title: string; readonly body: string; readonly key: string };
  readonly says: { readonly led: string; readonly line: string };
}

const en: OpenWords = {
  title: 'Open your account',
  lede: 'Name it, and you’re in.',
  whose: 'Whose account is it?',
  kinds: { INDIVIDUAL: ['Individual', 'In your own name'], COMPANY: ['Company', 'For a business'] },
  name: { INDIVIDUAL: ['Full name', 'Priya Sharma'], COMPANY: ['Company name', 'Meridian Pay Private Limited'] },
  you: 'You run it, signed in as {email}.',
  key: 'Open account',
  busy: 'Opening your account',
  invited: {
    title: '{name} wants you on the team',
    as: { ADMIN: 'As an administrator, if you say yes by {date}.', OPERATOR: 'As an operator, if you say yes by {date}.' },
    key: 'Join the team',
    note: 'Your email then belongs to that account. To trade on your own, open an account below.',
    or: 'or open your own',
  },
  next: {
    title: 'What comes next',
    lines: [
      ['Protect your account', 'with Telegram or an authenticator app, once'],
      ['Add your bank', 'where your rupees go'],
      ['Sell or buy USDT', 'you see the price before you say yes'],
    ],
    email: ['Protect your account', 'with your email or an authenticator app, once'],
  },
  known: {
    key: 'I already have an account by email',
    title: 'Your account’s email',
    body: 'We send it a code. After that, Telegram signs you in to that same account.',
  },
  trader: { title: 'Your own window', body: 'Your name on the sign, your prices, your clients. INRP2P holds the USDT on every deal.', key: 'Become a trader instead' },
  says: { led: 'NAME IT', line: 'I will be at the window for your first price.' },
};

const hi: OpenWords = {
  title: 'अपना खाता खोलें',
  lede: 'नाम लिखें, बस खाता तैयार।',
  whose: 'खाता किसका है?',
  kinds: { INDIVIDUAL: ['मेरा अपना', 'अपने नाम से'], COMPANY: ['कंपनी का', 'कारोबार के लिए'] },
  name: { INDIVIDUAL: ['पूरा नाम', 'Priya Sharma'], COMPANY: ['कंपनी का नाम', 'Meridian Pay Private Limited'] },
  you: 'इसे आप चलाएँगे। आप {email} से आए हैं।',
  key: 'खाता खोलें',
  busy: 'आपका खाता खुल रहा है',
  invited: {
    title: '{name} ने आपको अपनी टीम में बुलाया है',
    as: { ADMIN: 'एडमिन के तौर पर। {date} तक हाँ कह सकते हैं।', OPERATOR: 'ऑपरेटर के तौर पर। {date} तक हाँ कह सकते हैं।' },
    key: 'टीम में आएँ',
    note: 'फिर यह ईमेल उसी खाते का हो जाएगा। ख़ुद सौदे करने हैं, तो नीचे अपना खाता खोलें।',
    or: 'या अपना खाता खोलें',
  },
  next: {
    title: 'इसके बाद',
    lines: [
      ['खाता सुरक्षित करें', 'Telegram या ऑथेंटिकेटर ऐप से, बस एक बार'],
      ['अपना बैंक जोड़ें', 'जहाँ आपके रुपये आएँगे'],
      ['USDT बेचें या ख़रीदें', 'हाँ कहने से पहले भाव सामने होता है'],
    ],
    email: ['खाता सुरक्षित करें', 'ईमेल या ऑथेंटिकेटर ऐप से, बस एक बार'],
  },
  known: {
    key: 'मेरा खाता पहले से है, ईमेल से',
    title: 'आपके खाते का ईमेल',
    body: 'इस पर एक कोड भेजेंगे। फिर Telegram से भी आप उसी खाते में आएँगे।',
  },
  trader: { title: 'आपकी अपनी खिड़की', body: 'बोर्ड पर आपका नाम, आपके भाव, आपके ग्राहक। हर सौदे के USDT INRP2P सँभालता है।', key: 'ट्रेडर बनें' },
  says: { led: 'नाम लिखें', line: 'आपके पहले भाव के लिए मैं खिड़की पर मिलूँगा।' },
};

const hg: OpenWords = {
  title: 'Apna account kholein',
  lede: 'Naam likhein, bas account taiyaar.',
  whose: 'Account kiska hai?',
  kinds: { INDIVIDUAL: ['Mera apna', 'Apne naam se'], COMPANY: ['Company ka', 'Business ke liye'] },
  name: { INDIVIDUAL: ['Poora naam', 'Priya Sharma'], COMPANY: ['Company ka naam', 'Meridian Pay Private Limited'] },
  you: 'Ise aap chalayenge. Aap {email} se aaye hain.',
  key: 'Account kholein',
  busy: 'Aapka account khul raha hai',
  invited: {
    title: '{name} ne aapko apni team mein bulaya hai',
    as: { ADMIN: 'Admin ke taur par. {date} tak haan bol sakte hain.', OPERATOR: 'Operator ke taur par. {date} tak haan bol sakte hain.' },
    key: 'Team mein aayein',
    note: 'Phir yeh email usi account ka ho jaayega. Khud deals karni hain, to neeche apna account kholein.',
    or: 'ya apna account kholein',
  },
  next: {
    title: 'Iske baad',
    lines: [
      ['Account secure karein', 'Telegram ya authenticator app se, bas ek baar'],
      ['Apna bank jodein', 'jahan aapke rupaye aayenge'],
      ['USDT bechein ya kharidein', 'haan bolne se pehle price saamne hota hai'],
    ],
    email: ['Account secure karein', 'email ya authenticator app se, bas ek baar'],
  },
  known: {
    key: 'Mera account pehle se hai, email se',
    title: 'Aapke account ka email',
    body: 'Is par ek code bhejenge. Phir Telegram se bhi aap usi account mein aayenge.',
  },
  trader: { title: 'Aapki apni khidki', body: 'Board par aapka naam, aapke prices, aapke clients. Har deal ke USDT INRP2P sambhalta hai.', key: 'Trader banein' },
  says: { led: 'NAAM LIKHEIN', line: 'Aapke pehle price ke liye main khidki par milunga.' },
};

export const OPEN_WORDS: Record<Lang, OpenWords> = { en, hi, hg };
