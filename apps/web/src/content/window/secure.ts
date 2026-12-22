import type { Lang } from '../../i18n/lang.ts';

/**
 * How a person signs in and confirms what matters (ADR 0026), wherever it is set up: an authenticator, their Telegram,
 * their email, and where Bhai's messages reach them. These parts open over pages in any language and stand on a trader's
 * desk, so they carry all three and take the one they are drawn in (`useLang`).
 */
export interface SecureWords {
  readonly me: string;
  readonly notYet: string;
  readonly tooMany: string;
  readonly factor: { readonly title: string; readonly body: string; readonly key: string; readonly instead: string; readonly insteadOfEmail: string; readonly failed: string };
  readonly app: {
    readonly title: string;
    readonly body: string;
    readonly points: readonly string[];
    readonly key: string;
    readonly failed: string;
    readonly first: string;
    readonly steps: { readonly label: string; readonly names: readonly [scan: string, save: string, confirm: string] };
    readonly scan: { readonly title: string; readonly body: string; readonly open: string; readonly qr: string; readonly key: string; readonly next: string };
    readonly codes: { readonly title: string; readonly body: string; readonly list: string; readonly file: string; readonly saved: string; readonly next: string };
    readonly check: { readonly title: string; readonly body: string; readonly label: string; readonly key: string; readonly wrong: string; readonly back: string };
  };
  readonly copy: string;
  readonly copied: string;
  readonly email: {
    readonly title: string;
    readonly body: string;
    readonly label: string;
    readonly full: string;
    readonly key: string;
    readonly unsent: string;
    readonly already: string;
    readonly taken: string;
    readonly first: string;
    readonly code: { readonly title: string; readonly body: string; readonly label: string; readonly key: string; readonly wrong: string; readonly again: string; readonly other: string };
    readonly added: { readonly title: string; readonly body: string; readonly key: string };
    readonly joined: { readonly title: string; readonly body: string; readonly key: string };
  };
  /** Each line about the person's Telegram comes twice: with its `@name`, and for one that has none. */
  readonly telegram: {
    readonly on: string;
    readonly off: string;
    readonly linked: readonly [named: string, nameless: string];
    readonly onlyWayIn: readonly [named: string, nameless: string];
    readonly connect: string;
    readonly disconnect: string;
    readonly deals: { readonly title: string; readonly body: string; readonly label: string };
    /** What `telegram-link.ts` answers, by its own line. */
    readonly problems: Readonly<Record<string, string>>;
  };
  /** Telegram for alerts alone, where signing in with it is not set up. */
  readonly alerts: {
    readonly title: string;
    readonly on: string;
    readonly body: { readonly off: string; readonly waiting: string; readonly on: readonly [named: string, nameless: string] };
    readonly connect: string;
    readonly open: string;
    readonly renew: string;
  };
  readonly device: {
    readonly title: string;
    readonly on: string;
    readonly denied: string;
    readonly behindOn: string;
    readonly behindOff: string;
    readonly saysOn: string;
    readonly saysOff: string;
    readonly key: string;
    readonly iphone: { readonly title: string; readonly body: string; readonly key: string };
  };
}

const PROBLEMS = {
  tooMany: 'Too many tries in a short time. Wait a few minutes.',
  silent: 'Telegram isn’t answering just now. Try again in a moment.',
  stays: 'Telegram could not be disconnected just now. Try again in a moment.',
  taken: 'This Telegram already has its own INRP2P account. Sign in with Telegram and add this email in Account & security — if that account is still empty, the two become one.',
  cancelled: 'Connecting Telegram was cancelled.',
  unfinished: 'Telegram didn’t finish connecting. Try again.',
};

const en: SecureWords = {
  me: 'First, confirm it’s you',
  notYet: 'That did not confirm it. Try again.',
  tooMany: PROBLEMS.tooMany,
  factor: {
    title: 'Confirm changes with Telegram',
    body: 'Connect it once. After that our bot sends you a code when a bank or wallet is added, USDT is withdrawn or your team changes. You also sign in with one tap.',
    key: 'Connect Telegram',
    instead: 'Use an authenticator app instead',
    insteadOfEmail: 'Use an authenticator app instead',
    failed: 'Telegram could not be connected just now. Try again in a moment.',
  },
  app: {
    title: 'Protect where you are paid',
    body: 'An app on your phone shows a six-digit code. It confirms a new bank or wallet, a withdrawal, or a change to your team.',
    points: ['Nobody can move your money with your inbox alone', 'Works with Google Authenticator, Microsoft Authenticator, 1Password or Authy', 'Takes about a minute'],
    key: 'Set up authenticator',
    failed: 'The authenticator could not be set up just now. Try again in a moment.',
    first: 'An authenticator changes how you confirm what matters, so setting one up is confirmed first.',
    steps: { label: 'Authenticator set-up', names: ['Scan', 'Save codes', 'Confirm'] },
    scan: {
      title: 'Scan with your authenticator app',
      body: 'Open the app, choose to add an account, and point the camera here.',
      open: 'On this phone? Open in the app',
      qr: 'QR code to add INRP2P to your authenticator app',
      key: 'Can’t scan? Type this key for {name}',
      next: 'I’ve added it',
    },
    codes: {
      title: 'Keep your recovery codes',
      body: 'Lost your phone? Each code works once in place of the app. They are shown only now.',
      list: 'Recovery codes',
      file: 'Download',
      saved: 'I’ve saved them somewhere safe',
      next: 'Continue',
    },
    check: {
      title: 'Enter the code from your app',
      body: 'It changes every thirty seconds. Type the one showing now.',
      label: 'Authenticator code',
      key: 'Turn on authenticator',
      wrong: 'That code was not accepted. Type the one your app shows now.',
      back: 'Back to the QR code',
    },
  },
  copy: 'Copy',
  copied: 'Copied',
  email: {
    title: 'Add your email',
    body: 'You signed up with Telegram. With your email you sign in by code too, and confirm what you change from Telegram.',
    label: 'Email',
    full: 'Enter your full email, like name@example.com.',
    key: 'Send a code',
    unsent: 'The code could not be sent just now. Try again in a moment.',
    already: 'This account already has its email.',
    taken: 'This email already has its own INRP2P account. Use another one here, or sign out and sign in with that one.',
    first: 'An email becomes a way to sign in, so adding one is confirmed first.',
    code: {
      title: 'Enter the code we sent',
      body: 'Six digits, sent to {to}. They work for five minutes.',
      label: 'Email code',
      key: 'Add email',
      wrong: 'That code was not accepted. Check the latest email, or send a new code.',
      again: 'Send a new code',
      other: 'Use another email',
    },
    added: { title: 'Email added', body: '{to} now signs you in by code, and confirms what you change from Telegram.', key: 'Done' },
    joined: { title: 'Your accounts are one now', body: '{to} already had an INRP2P account, so your Telegram now signs in to that one. Sign in again with Telegram to carry on there.', key: 'Sign in again' },
  },
  telegram: {
    on: 'Connected',
    off: 'Sign in with one tap, confirm changes with a code from the INRP2P bot, and get your deal alerts there.',
    linked: ['{who} signs you in with one tap and gets the codes that confirm your changes.', 'It signs you in with one tap and gets the codes that confirm your changes.'],
    onlyWayIn: ['You signed up with {who}, and it signs you in with one tap. Add your email to have a second way in.', 'You signed up with it, and it signs you in with one tap. Add your email to have a second way in.'],
    connect: 'Connect Telegram',
    disconnect: 'Disconnect',
    deals: { title: 'Deal alerts', body: 'New deals, your moves and your deadlines, the moment they happen. Off, they come to your devices instead.', label: 'Deal alerts in Telegram' },
    problems: {
      ...Object.fromEntries(Object.values(PROBLEMS).map((line) => [line, line])),
      [PROBLEMS.taken]: 'This Telegram already has an INRP2P account of its own. Sign in with Telegram and add this email there: if that account is still empty, the two become one.',
    },
  },
  alerts: {
    title: 'Alerts in Telegram',
    on: 'On',
    body: {
      off: 'New deals, your moves and your deadlines, in your own Telegram the moment they happen.',
      waiting: 'Open Telegram and press Start. This slip turns on by itself.',
      on: ['New deals, your moves and your deadlines go to {who}.', 'New deals, your moves and your deadlines go to your chat.'],
    },
    connect: 'Connect',
    open: 'Open Telegram',
    renew: 'New link',
  },
  device: {
    title: 'Notifications on this device',
    on: 'On',
    denied: 'This browser blocks notifications from INRP2P. Allow them in the browser’s site settings, then come back.',
    behindOn: 'Your alerts go to Telegram. This device takes over when you turn them off there, or when Telegram can’t reach you.',
    behindOff: 'Your alerts go to Telegram. Turn this on, and this device takes over when Telegram can’t reach you.',
    saysOn: 'Prices found for you and your moves in a deal, on this device, the moment they happen.',
    saysOff: 'Prices found for you and your moves in a deal, on this device, even with the page closed.',
    key: 'Turn on',
    iphone: { title: 'Notifications on this iPhone', body: 'An iPhone sends them only to apps on its Home Screen. Add INRP2P there, open it from its icon, and turn them on.', key: 'How to add' },
  },
};

const hi: SecureWords = {
  me: 'पहले बताएँ कि आप ही हैं',
  notYet: 'इससे पक्का नहीं हुआ। फिर कोशिश करें।',
  tooMany: 'थोड़े समय में बहुत बार कोशिश हुई। कुछ मिनट रुकें।',
  factor: {
    title: 'बदलाव Telegram से पक्के करें',
    body: 'एक बार जोड़ लें। फिर बैंक या वॉलेट जोड़ने, USDT निकालने या टीम बदलने पर हमारा बॉट आपको कोड भेजेगा। साइन इन भी एक टैप में होगा।',
    key: 'Telegram जोड़ें',
    instead: 'Telegram नहीं, authenticator ऐप लगाएँ',
    insteadOfEmail: 'ईमेल नहीं, authenticator ऐप लगाएँ',
    failed: 'Telegram अभी जुड़ नहीं पाया। थोड़ी देर में फिर कोशिश करें।',
  },
  app: {
    title: 'आपका पैसा कहाँ जाए, इसकी रखवाली',
    body: 'आपके फ़ोन का एक ऐप छह अंकों का कोड दिखाता है। नया बैंक या वॉलेट, USDT निकालना या टीम में बदलाव उसी कोड से पक्का होता है।',
    points: ['सिर्फ़ आपका ईमेल खोलकर कोई आपका पैसा नहीं ले सकता', 'Google Authenticator, Microsoft Authenticator, 1Password और Authy, सब चलते हैं', 'बस एक मिनट लगता है'],
    key: 'authenticator लगाएँ',
    failed: 'authenticator अभी लग नहीं पाया। थोड़ी देर में फिर कोशिश करें।',
    first: 'authenticator से पक्का करने का तरीक़ा बदलता है, इसलिए पहले आपसे पूछते हैं।',
    steps: { label: 'authenticator लगाने के क़दम', names: ['स्कैन', 'कोड रखें', 'पक्का करें'] },
    scan: {
      title: 'authenticator ऐप से स्कैन करें',
      body: 'ऐप खोलें, नया खाता जोड़ना चुनें और कैमरा यहाँ रखें।',
      open: 'इसी फ़ोन पर हैं? ऐप में खोलें',
      qr: 'INRP2P को authenticator ऐप में जोड़ने का QR कोड',
      key: 'स्कैन नहीं हो रहा? {name} के लिए यह कोड लिखें',
      next: 'जोड़ लिया',
    },
    codes: {
      title: 'ये रिकवरी कोड सँभालकर रखें',
      body: 'फ़ोन खो गया? तो ऐप की जगह हर कोड एक बार चलता है। ये सिर्फ़ अभी दिखेंगे।',
      list: 'रिकवरी कोड',
      file: 'फ़ाइल में लें',
      saved: 'मैंने इन्हें सुरक्षित जगह रख लिया है',
      next: 'आगे बढ़ें',
    },
    check: {
      title: 'ऐप में दिख रहा कोड लिखें',
      body: 'यह हर तीस सेकंड में बदलता है। जो अभी दिख रहा है, वही लिखें।',
      label: 'authenticator कोड',
      key: 'authenticator चालू करें',
      wrong: 'यह कोड नहीं चला। ऐप में अभी जो दिख रहा है, वह लिखें।',
      back: 'वापस QR कोड पर',
    },
  },
  copy: 'कॉपी करें',
  copied: 'कॉपी हुआ',
  email: {
    title: 'अपना ईमेल जोड़ें',
    body: 'आपने Telegram से खाता खोला था। ईमेल जोड़ेंगे तो उसके कोड से भी साइन इन होगा, और Telegram से किए बदलाव भी पक्के होंगे।',
    label: 'ईमेल',
    full: 'पूरा ईमेल लिखें, जैसे name@example.com',
    key: 'कोड भेजें',
    unsent: 'कोड अभी नहीं जा पाया। थोड़ी देर में फिर कोशिश करें।',
    already: 'इस खाते में ईमेल पहले से है।',
    taken: 'इस ईमेल का अपना INRP2P खाता पहले से है। यहाँ दूसरा ईमेल लिखें, या साइन आउट करके उसी से साइन इन करें।',
    first: 'ईमेल से साइन इन भी होता है, इसलिए जोड़ने से पहले आपसे पूछते हैं।',
    code: {
      title: 'भेजा हुआ कोड लिखें',
      body: '{to} पर छह अंक भेजे हैं। ये पाँच मिनट चलेंगे।',
      label: 'ईमेल का कोड',
      key: 'ईमेल जोड़ें',
      wrong: 'यह कोड नहीं चला। सबसे नया ईमेल देखें, या नया कोड मँगाएँ।',
      again: 'नया कोड भेजें',
      other: 'दूसरा ईमेल लिखें',
    },
    added: { title: 'ईमेल जुड़ गया', body: 'अब {to} के कोड से भी साइन इन होगा, और Telegram से किए बदलाव भी पक्के होंगे।', key: 'ठीक है' },
    joined: { title: 'आपके दोनों खाते एक हो गए', body: '{to} का INRP2P खाता पहले से था, इसलिए आपका Telegram अब उसी में साइन इन करता है। वहाँ जाने के लिए Telegram से फिर साइन इन करें।', key: 'फिर साइन इन करें' },
  },
  telegram: {
    on: 'जुड़ा है',
    off: 'एक टैप में साइन इन करें, INRP2P बॉट के कोड से बदलाव पक्के करें, और सौदों की ख़बर वहीं पाएँ।',
    linked: ['{who} से एक टैप में साइन इन होता है, और बदलाव पक्के करने के कोड भी वहीं आते हैं।', 'इससे एक टैप में साइन इन होता है, और बदलाव पक्के करने के कोड भी यहीं आते हैं।'],
    onlyWayIn: ['आपने {who} से खाता खोला था, और उसी से एक टैप में साइन इन होता है। ईमेल भी जोड़ लें, ताकि आने का दूसरा रास्ता रहे।', 'आपने इसी से खाता खोला था, और इसी से एक टैप में साइन इन होता है। ईमेल भी जोड़ लें, ताकि आने का दूसरा रास्ता रहे।'],
    connect: 'Telegram जोड़ें',
    disconnect: 'हटाएँ',
    deals: { title: 'सौदों की ख़बर', body: 'नए सौदे, आपकी बारी और उसका समय, उसी पल। बंद करेंगे तो ये आपके फ़ोन या कंप्यूटर पर आएँगे।', label: 'Telegram पर सौदों की ख़बर' },
    problems: {
      [PROBLEMS.tooMany]: 'थोड़े समय में बहुत बार कोशिश हुई। कुछ मिनट रुकें।',
      [PROBLEMS.silent]: 'Telegram अभी जवाब नहीं दे रहा। थोड़ी देर में फिर कोशिश करें।',
      [PROBLEMS.stays]: 'Telegram अभी हट नहीं पाया। थोड़ी देर में फिर कोशिश करें।',
      [PROBLEMS.taken]: 'इस Telegram का अपना INRP2P खाता पहले से है। Telegram से साइन इन करें और खाते के पेज पर यह ईमेल जोड़ें। वह खाता अब तक ख़ाली है, तो दोनों एक हो जाएँगे।',
      [PROBLEMS.cancelled]: 'Telegram जोड़ना बीच में रोक दिया गया।',
      [PROBLEMS.unfinished]: 'Telegram पूरा नहीं जुड़ा। फिर कोशिश करें।',
    },
  },
  alerts: {
    title: 'Telegram पर ख़बर',
    on: 'चालू',
    body: {
      off: 'नए सौदे, आपकी बारी और उसका समय, आपके अपने Telegram पर, उसी पल।',
      waiting: 'Telegram खोलें और Start दबाएँ। यह पर्ची अपने आप चालू हो जाएगी।',
      on: ['नए सौदे, आपकी बारी और उसका समय {who} पर जाते हैं।', 'नए सौदे, आपकी बारी और उसका समय आपकी चैट में जाते हैं।'],
    },
    connect: 'जोड़ें',
    open: 'Telegram खोलें',
    renew: 'नया लिंक',
  },
  device: {
    title: 'इस डिवाइस पर सूचनाएँ',
    on: 'चालू',
    denied: 'इस ब्राउज़र ने INRP2P की सूचनाएँ रोक रखी हैं। ब्राउज़र की साइट सेटिंग में इन्हें चालू करें और लौट आएँ।',
    behindOn: 'आपकी ख़बरें Telegram पर जाती हैं। वहाँ बंद करेंगे या Telegram नहीं पहुँचेगा, तो यह डिवाइस बताएगा।',
    behindOff: 'आपकी ख़बरें Telegram पर जाती हैं। इसे चालू कर लें, तो Telegram न पहुँचने पर यह डिवाइस बताएगा।',
    saysOn: 'आपका भाव मिलते ही और सौदे में आपकी बारी आते ही, इसी डिवाइस पर।',
    saysOff: 'आपका भाव मिलते ही और सौदे में आपकी बारी आते ही, इसी डिवाइस पर, पेज बंद हो तब भी।',
    key: 'चालू करें',
    iphone: { title: 'इस iPhone पर सूचनाएँ', body: 'iPhone सूचनाएँ सिर्फ़ होम स्क्रीन के ऐप को देता है। INRP2P को वहाँ जोड़ें, उसके आइकन से खोलें और सूचनाएँ चालू करें।', key: 'कैसे जोड़ें' },
  },
};

const hg: SecureWords = {
  me: 'Pehle batayein ki aap hi hain',
  notYet: 'Isse pakka nahi hua. Phir koshish karein.',
  tooMany: 'Thode time mein bahut baar koshish hui. Kuch minute rukein.',
  factor: {
    title: 'Badlaav Telegram se pakke karein',
    body: 'Ek baar jod lein. Phir bank ya wallet jodne, USDT nikalne ya team badalne par hamara bot aapko code bhejega. Sign in bhi ek tap mein hoga.',
    key: 'Telegram jodein',
    instead: 'Telegram nahi, authenticator app lagayein',
    insteadOfEmail: 'Email nahi, authenticator app lagayein',
    failed: 'Telegram abhi jud nahi paya. Thodi der mein phir koshish karein.',
  },
  app: {
    title: 'Aapka paisa kahan jaye, iski rakhwali',
    body: 'Aapke phone ka ek app chhe digits ka code dikhata hai. Naya bank ya wallet, USDT nikalna ya team mein badlaav usi code se pakka hota hai.',
    points: ['Sirf aapka email kholkar koi aapka paisa nahi le sakta', 'Google Authenticator, Microsoft Authenticator, 1Password aur Authy, sab chalte hain', 'Bas ek minute lagta hai'],
    key: 'Authenticator lagayein',
    failed: 'Authenticator abhi lag nahi paya. Thodi der mein phir koshish karein.',
    first: 'Authenticator se pakka karne ka tareeka badalta hai, isliye pehle aapse poochhte hain.',
    steps: { label: 'Authenticator lagane ke steps', names: ['Scan', 'Codes rakhein', 'Pakka karein'] },
    scan: {
      title: 'Authenticator app se scan karein',
      body: 'App kholein, naya account jodna chunein aur camera yahan rakhein.',
      open: 'Isi phone par hain? App mein kholein',
      qr: 'INRP2P ko authenticator app mein jodne ka QR code',
      key: 'Scan nahi ho raha? {name} ke liye yeh code likhein',
      next: 'Jod liya',
    },
    codes: {
      title: 'Yeh recovery codes sambhalkar rakhein',
      body: 'Phone kho gaya? Toh app ki jagah har code ek baar chalta hai. Yeh sirf abhi dikhenge.',
      list: 'Recovery codes',
      file: 'File mein lein',
      saved: 'Maine inhe safe jagah rakh liya hai',
      next: 'Aage badhein',
    },
    check: {
      title: 'App mein dikh raha code likhein',
      body: 'Yeh har tees second mein badalta hai. Jo abhi dikh raha hai, wahi likhein.',
      label: 'Authenticator ka code',
      key: 'Authenticator chalu karein',
      wrong: 'Yeh code nahi chala. App mein abhi jo dikh raha hai, woh likhein.',
      back: 'Wapas QR code par',
    },
  },
  copy: 'Copy karein',
  copied: 'Copy hua',
  email: {
    title: 'Apna email jodein',
    body: 'Aapne Telegram se account khola tha. Email jodenge toh uske code se bhi sign in hoga, aur Telegram se kiye badlaav bhi pakke honge.',
    label: 'Email',
    full: 'Poora email likhein, jaise name@example.com',
    key: 'Code bhejein',
    unsent: 'Code abhi nahi ja paya. Thodi der mein phir koshish karein.',
    already: 'Is account mein email pehle se hai.',
    taken: 'Is email ka apna INRP2P account pehle se hai. Yahan doosra email likhein, ya sign out karke usi se sign in karein.',
    first: 'Email se sign in bhi hota hai, isliye jodne se pehle aapse poochhte hain.',
    code: {
      title: 'Bheja hua code likhein',
      body: '{to} par chhe digits bheje hain. Yeh paanch minute chalenge.',
      label: 'Email ka code',
      key: 'Email jodein',
      wrong: 'Yeh code nahi chala. Sabse naya email dekhein, ya naya code mangayein.',
      again: 'Naya code bhejein',
      other: 'Doosra email likhein',
    },
    added: { title: 'Email jud gaya', body: 'Ab {to} ke code se bhi sign in hoga, aur Telegram se kiye badlaav bhi pakke honge.', key: 'Theek hai' },
    joined: { title: 'Aapke dono account ek ho gaye', body: '{to} ka INRP2P account pehle se tha, isliye aapka Telegram ab usi mein sign in karta hai. Wahan jaane ke liye Telegram se phir sign in karein.', key: 'Phir sign in karein' },
  },
  telegram: {
    on: 'Juda hai',
    off: 'Ek tap mein sign in karein, INRP2P bot ke code se badlaav pakke karein, aur deals ki khabar wahin paayein.',
    linked: ['{who} se ek tap mein sign in hota hai, aur badlaav pakke karne ke code bhi wahin aate hain.', 'Isse ek tap mein sign in hota hai, aur badlaav pakke karne ke code bhi yahin aate hain.'],
    onlyWayIn: ['Aapne {who} se account khola tha, aur usi se ek tap mein sign in hota hai. Email bhi jod lein, taaki aane ka doosra raasta rahe.', 'Aapne isi se account khola tha, aur isi se ek tap mein sign in hota hai. Email bhi jod lein, taaki aane ka doosra raasta rahe.'],
    connect: 'Telegram jodein',
    disconnect: 'Hatayein',
    deals: { title: 'Deals ki khabar', body: 'Nayi deals, aapki baari aur uska time, usi pal. Band karenge toh yeh aapke phone ya computer par aayenge.', label: 'Telegram par deals ki khabar' },
    problems: {
      [PROBLEMS.tooMany]: 'Thode time mein bahut baar koshish hui. Kuch minute rukein.',
      [PROBLEMS.silent]: 'Telegram abhi jawab nahi de raha. Thodi der mein phir koshish karein.',
      [PROBLEMS.stays]: 'Telegram abhi hat nahi paya. Thodi der mein phir koshish karein.',
      [PROBLEMS.taken]: 'Is Telegram ka apna INRP2P account pehle se hai. Telegram se sign in karein aur account ke page par yeh email jodein. Woh account ab tak khaali hai, toh dono ek ho jayenge.',
      [PROBLEMS.cancelled]: 'Telegram jodna beech mein rok diya gaya.',
      [PROBLEMS.unfinished]: 'Telegram poora nahi juda. Phir koshish karein.',
    },
  },
  alerts: {
    title: 'Telegram par khabar',
    on: 'Chalu',
    body: {
      off: 'Nayi deals, aapki baari aur uska time, aapke apne Telegram par, usi pal.',
      waiting: 'Telegram kholein aur Start dabaayein. Yeh parchi apne aap chalu ho jayegi.',
      on: ['Nayi deals, aapki baari aur uska time {who} par jaate hain.', 'Nayi deals, aapki baari aur uska time aapki chat mein jaate hain.'],
    },
    connect: 'Jodein',
    open: 'Telegram kholein',
    renew: 'Naya link',
  },
  device: {
    title: 'Is device par notifications',
    on: 'Chalu',
    denied: 'Is browser ne INRP2P ke notifications rok rakhe hain. Browser ki site settings mein inhe chalu karein aur laut aayein.',
    behindOn: 'Aapki khabar Telegram par jaati hai. Wahan band karenge ya Telegram nahi pahunchega, toh yeh device batayega.',
    behindOff: 'Aapki khabar Telegram par jaati hai. Ise chalu kar lein, toh Telegram na pahunchne par yeh device batayega.',
    saysOn: 'Aapka price milte hi aur deal mein aapki baari aate hi, isi device par.',
    saysOff: 'Aapka price milte hi aur deal mein aapki baari aate hi, isi device par, page band ho tab bhi.',
    key: 'Chalu karein',
    iphone: { title: 'Is iPhone par notifications', body: 'iPhone notifications sirf Home Screen ke app ko deta hai. INRP2P ko wahan jodein, uske icon se kholein aur notifications chalu karein.', key: 'Kaise jodein' },
  },
};

export const SECURE_WORDS: Record<Lang, SecureWords> = { en, hi, hg };
