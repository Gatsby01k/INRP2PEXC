import type { Lang } from '../../i18n/lang.ts';

/** What one door says on its slip, and beside it. */
export interface DoorSlip {
  readonly title: string;
  readonly lede: string;
}

/** The entrance (`/sign-in`, `/become-a-trader`): one question on the slip, then the code. */
export interface EntranceWords {
  /** The way back, and where it leads. */
  readonly back: string;
  readonly backTail: string;
  readonly client: DoorSlip;
  /** The same door where Telegram is offered: either way in also opens an account. */
  readonly telegram: DoorSlip;
  readonly trader: DoorSlip;
  /** A trader's door where Telegram is offered. */
  readonly traderTelegram: DoorSlip;
  /** Before the address somebody picked on the trader page: "Your address  inrp2p.com/sharma-otc". */
  readonly address: string;
  readonly email: string;
  readonly go: string;
  readonly or: string;
  readonly orEmail: string;
  readonly telegramKey: string;
  readonly telegramLast: string;
  readonly check: string;
  /** Before the masked address: "6 digits, sent to v•••@company.com". */
  readonly sent: string;
  readonly code: string;
  readonly enter: string;
  readonly wait: string;
  readonly again: string;
  readonly another: string;
  readonly good: string;
  /** The part of the slip that is read before anything is typed. */
  readonly secret: readonly [string, string];
  /** What is happening while a key is busy, for whoever cannot see it. */
  readonly busy: { readonly send: string; readonly verify: string; readonly telegram: string; readonly open: string };
  readonly says: {
    readonly email: string;
    readonly unsent: string;
    readonly unchecked: string;
    readonly tooMany: string;
    readonly refused: string;
    readonly resent: string;
    readonly telegramAccount: string;
    readonly telegramCancelled: string;
    readonly telegramFailed: string;
    readonly telegramSilent: string;
  };
  /** Beside the slip: what holds at this window, or what comes after the code for a trader. */
  readonly here: { readonly title: string; readonly lines: readonly string[] };
  /**
   * A trader's way from this door to an open window. The first step is the way in that is offered here; the last two are
   * the programme's as it stands: with a Security Reserve, or with none to start (ADR 0040).
   */
  readonly next: {
    readonly title: string;
    readonly code: readonly [string, string];
    readonly either: readonly [string, string];
    readonly apply: readonly [string, string];
    readonly reserve: readonly (readonly [string, string])[];
    readonly open: readonly (readonly [string, string])[];
  };
  /** The other door, for whoever came in by the wrong one. */
  readonly toTrader: { readonly title: string; readonly body: string; readonly key: string };
  readonly toClient: { readonly title: string; readonly body: string; readonly key: string };
  /** On the shutter of a window nobody has opened yet. */
  readonly yourName: string;
}

const en: EntranceWords = {
  back: 'Back',
  backTail: 'to exchange',
  client: { title: 'One email. No password.', lede: 'We send a code to your email. New here? The same code opens your account.' },
  telegram: { title: 'No password. Ever.', lede: 'Continue with Telegram, or get a code by email. New here? Either one opens your account.' },
  trader: { title: 'Open your exchange.', lede: 'Your name on the sign, your prices, your clients. INRP2P holds the USDT on every deal. It starts with your email.' },
  traderTelegram: { title: 'Open your exchange.', lede: 'Your name on the sign, your prices, your clients. INRP2P holds the USDT on every deal.' },
  address: 'Your address',
  email: 'Email',
  go: 'Continue',
  or: 'or',
  orEmail: 'or use your email',
  telegramKey: 'Continue with Telegram',
  telegramLast: 'You came this way last time',
  check: 'Check your email.',
  sent: '6 digits, sent to',
  code: 'Verification code',
  enter: 'Go in',
  wait: 'Resend in {time}',
  again: 'Send it again',
  another: 'Use another email',
  good: 'Good for {minutes} minutes. Not there? Look in spam.',
  secret: ['The code is yours alone', 'INRP2P never asks for it on a call or in a chat.'],
  busy: { send: 'Sending a code', verify: 'Checking the code', telegram: 'Opening Telegram', open: 'Opening the window' },
  says: {
    email: 'Enter your full email, like name@example.com.',
    unsent: 'We couldn’t send a code just now. Try again in a moment.',
    unchecked: 'We couldn’t check the code just now. Try again in a moment.',
    tooMany: 'Too many attempts. Wait a few minutes, then try again.',
    refused: 'That code wasn’t accepted. Check it, or send a new one.',
    resent: 'A new code is on its way.',
    telegramAccount: 'We couldn’t open an account with this Telegram just now. Try again, or use your email.',
    telegramCancelled: 'Telegram sign-in was cancelled. Try again, or use your email.',
    telegramFailed: 'Telegram sign-in didn’t finish. Try again, or use your email.',
    telegramSilent: 'Telegram isn’t answering just now. Try again, or use your email.',
  },
  here: {
    title: 'At this window',
    lines: ['Bhai holds the USDT until the rupees are in the bank', 'The price you say yes to does not move', 'Rupees go bank to bank, by UPI or IMPS'],
  },
  next: {
    title: 'What comes next',
    code: ['Your code', '6 digits, by email'],
    either: ['You come in', 'with Telegram or a code by email'],
    apply: ['Three short steps', 'who you are, what you trade, where you settle'],
    reserve: [
      ['Your Security Reserve', 'from your own wallet'],
      ['INRP2P says yes', 'and your shutter goes up'],
    ],
    open: [
      ['INRP2P says yes', 'no deposit to start'],
      ['Your shutter goes up', 'and every deal raises your limit'],
    ],
  },
  toTrader: { title: 'Your own window', body: 'Your name on the sign, your prices, your shutter. Earn {margin} on every USDT you sell.', key: 'Open your exchange' },
  toClient: { title: 'Here to buy or sell USDT?', body: 'That is the other window. You come in the same way.', key: 'Sign in or open an account' },
  yourName: 'YOUR NAME',
};

const hi: EntranceWords = {
  back: 'वापस',
  backTail: 'साइट पर',
  client: { title: 'बस एक ईमेल। पासवर्ड नहीं।', lede: 'आपके ईमेल पर एक कोड भेजेंगे। पहली बार आए हैं? इसी कोड से आपका खाता खुल जाता है।' },
  telegram: { title: 'पासवर्ड? कभी नहीं।', lede: 'Telegram से आएँ, या ईमेल पर कोड मँगाएँ। पहली बार आए हैं? दोनों से खाता खुल जाता है।' },
  trader: { title: 'अपना एक्सचेंज खोलें।', lede: 'बोर्ड पर आपका नाम, आपके भाव, आपके ग्राहक। हर सौदे के USDT INRP2P सँभालता है। शुरुआत आपके ईमेल से।' },
  traderTelegram: { title: 'अपना एक्सचेंज खोलें।', lede: 'बोर्ड पर आपका नाम, आपके भाव, आपके ग्राहक। हर सौदे के USDT INRP2P सँभालता है।' },
  address: 'आपका पता',
  email: 'ईमेल',
  go: 'कोड भेजें',
  or: 'या',
  orEmail: 'या ईमेल से आएँ',
  telegramKey: 'Telegram से आएँ',
  telegramLast: 'पिछली बार आप इसी से आए थे',
  check: 'अपना ईमेल देखें।',
  sent: '6 अंकों का कोड यहाँ भेजा है:',
  code: '6 अंकों का कोड',
  enter: 'अंदर आएँ',
  wait: '{time} में दोबारा भेज सकते हैं',
  again: 'कोड दोबारा भेजें',
  another: 'दूसरा ईमेल डालें',
  good: 'कोड {minutes} मिनट चलता है। न दिखे तो स्पैम भी देखें।',
  secret: ['यह कोड सिर्फ़ आपका है', 'INRP2P इसे फ़ोन या चैट पर कभी नहीं माँगता।'],
  busy: { send: 'कोड भेज रहे हैं', verify: 'कोड जाँच रहे हैं', telegram: 'Telegram खुल रहा है', open: 'खिड़की खुल रही है' },
  says: {
    email: 'पूरा ईमेल लिखें, जैसे name@example.com',
    unsent: 'अभी कोड नहीं भेज पाए। थोड़ी देर में फिर कोशिश करें।',
    unchecked: 'अभी कोड जाँच नहीं पाए। थोड़ी देर में फिर कोशिश करें।',
    tooMany: 'बहुत बार कोशिश हो गई। कुछ मिनट रुककर फिर करें।',
    refused: 'यह कोड नहीं चला। फिर से देखें, या नया मँगाएँ।',
    resent: 'नया कोड भेज दिया है।',
    telegramAccount: 'अभी इस Telegram से खाता नहीं खोल पाए। फिर कोशिश करें, या ईमेल से आएँ।',
    telegramCancelled: 'Telegram से आना रद्द हो गया। फिर कोशिश करें, या ईमेल से आएँ।',
    telegramFailed: 'Telegram से आना पूरा नहीं हुआ। फिर कोशिश करें, या ईमेल से आएँ।',
    telegramSilent: 'Telegram अभी जवाब नहीं दे रहा। फिर कोशिश करें, या ईमेल से आएँ।',
  },
  here: {
    title: 'इस खिड़की पर',
    lines: ['रुपये बैंक में आने तक USDT भाई के पास रहते हैं', 'जिस भाव पर आप हाँ कहते हैं, वह बदलता नहीं', 'रुपये सीधे बैंक से बैंक, UPI या IMPS से'],
  },
  next: {
    title: 'आगे क्या होगा',
    code: ['आपका कोड', '6 अंक, ईमेल पर'],
    either: ['आप अंदर आते हैं', 'Telegram से, या ईमेल के कोड से'],
    apply: ['तीन छोटे कदम', 'आप कौन हैं, क्या ट्रेड करते हैं, पैसा कहाँ आए'],
    reserve: [
      ['आपका सिक्योरिटी रिज़र्व', 'आपके अपने वॉलेट से'],
      ['INRP2P की हाँ', 'और आपका शटर उठ जाता है'],
    ],
    open: [
      ['INRP2P की हाँ', 'शुरू करने के लिए कोई डिपॉज़िट नहीं'],
      ['आपका शटर उठता है', 'और हर सौदे से आपकी लिमिट बढ़ती है'],
    ],
  },
  toTrader: { title: 'आपकी अपनी खिड़की', body: 'बोर्ड पर आपका नाम, आपके भाव, आपका शटर। हर USDT पर {margin} कमाएँ।', key: 'अपना एक्सचेंज खोलें' },
  toClient: { title: 'USDT बेचने या ख़रीदने आए हैं?', body: 'वह दूसरी खिड़की है। अंदर आने का तरीक़ा यही है।', key: 'साइन इन करें या खाता खोलें' },
  yourName: 'आपका नाम',
};

const hg: EntranceWords = {
  back: 'Wapas',
  backTail: 'site par',
  client: { title: 'Bas ek email. Password nahi.', lede: 'Aapke email par ek code bhejenge. Pehli baar aaye hain? Isi code se aapka account khul jaata hai.' },
  telegram: { title: 'Password? Kabhi nahi.', lede: 'Telegram se aayein, ya email par code mangayein. Pehli baar aaye hain? Dono se account khul jaata hai.' },
  trader: { title: 'Apna exchange kholein.', lede: 'Board par aapka naam, aapke rate, aapke clients. Har deal ke USDT INRP2P sambhalta hai. Shuruaat aapke email se.' },
  traderTelegram: { title: 'Apna exchange kholein.', lede: 'Board par aapka naam, aapke rate, aapke clients. Har deal ke USDT INRP2P sambhalta hai.' },
  address: 'Aapka address',
  email: 'Email',
  go: 'Code bhejein',
  or: 'ya',
  orEmail: 'ya email se aayein',
  telegramKey: 'Telegram se aayein',
  telegramLast: 'Pichhli baar aap isi se aaye the',
  check: 'Apna email dekhein.',
  sent: '6 digit ka code yahan bheja hai:',
  code: '6 digit ka code',
  enter: 'Andar aayein',
  wait: '{time} mein dobara bhej sakte hain',
  again: 'Code dobara bhejein',
  another: 'Doosra email daalein',
  good: 'Code {minutes} minute chalta hai. Na dikhe toh spam bhi dekhein.',
  secret: ['Yeh code sirf aapka hai', 'INRP2P ise call ya chat par kabhi nahi maangta.'],
  busy: { send: 'Code bhej rahe hain', verify: 'Code check kar rahe hain', telegram: 'Telegram khul raha hai', open: 'Khidki khul rahi hai' },
  says: {
    email: 'Poora email likhein, jaise name@example.com',
    unsent: 'Abhi code nahi bhej paaye. Thodi der mein phir koshish karein.',
    unchecked: 'Abhi code check nahi kar paaye. Thodi der mein phir koshish karein.',
    tooMany: 'Bahut baar koshish ho gayi. Kuch minute ruk kar phir karein.',
    refused: 'Yeh code nahi chala. Phir se dekhein, ya naya mangayein.',
    resent: 'Naya code bhej diya hai.',
    telegramAccount: 'Abhi is Telegram se account nahi khol paaye. Phir koshish karein, ya email se aayein.',
    telegramCancelled: 'Telegram se aana cancel ho gaya. Phir koshish karein, ya email se aayein.',
    telegramFailed: 'Telegram se aana poora nahi hua. Phir koshish karein, ya email se aayein.',
    telegramSilent: 'Telegram abhi jawab nahi de raha. Phir koshish karein, ya email se aayein.',
  },
  here: {
    title: 'Is khidki par',
    lines: ['Rupaye bank mein aane tak USDT Bhai ke paas rehte hain', 'Jis price par aap haan kehte hain, woh badalta nahi', 'Rupaye seedhe bank se bank, UPI ya IMPS se'],
  },
  next: {
    title: 'Aage kya hoga',
    code: ['Aapka code', '6 digit, email par'],
    either: ['Aap andar aate hain', 'Telegram se, ya email ke code se'],
    apply: ['Teen chhote step', 'aap kaun hain, kya trade karte hain, paisa kahan aaye'],
    reserve: [
      ['Aapka Security Reserve', 'aapke apne wallet se'],
      ['INRP2P ki haan', 'aur aapka shutter uth jaata hai'],
    ],
    open: [
      ['INRP2P ki haan', 'shuru karne ke liye koi deposit nahi'],
      ['Aapka shutter uthta hai', 'aur har deal se aapki limit badhti hai'],
    ],
  },
  toTrader: { title: 'Aapki apni khidki', body: 'Board par aapka naam, aapke rate, aapka shutter. Har USDT par {margin} kamaayein.', key: 'Apna exchange kholein' },
  toClient: { title: 'USDT bechne ya kharidne aaye hain?', body: 'Woh doosri khidki hai. Andar aane ka tareeka yahi hai.', key: 'Sign in karein ya account kholein' },
  yourName: 'AAPKA NAAM',
};

export const ENTRANCE_WORDS: Record<Lang, EntranceWords> = { en, hi, hg };
