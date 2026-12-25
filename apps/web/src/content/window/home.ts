import type { Lang } from '../../i18n/lang.ts';
import { ABOUT_WORDS, FOOTER, FOOTER_NOTE, ONBOARDING, OWN_ACCOUNTS, OWN_DESK } from '../site.ts';

/**
 * The home page's words, in the three ways the window speaks (DECISIONS D-47). `{margin}` and `{fee}` are the trader
 * programme's terms (`site.ts` `withTerms`); every other name in braces is filled in where the line is drawn.
 *
 * The rules of the public copy hold in every language (`test/site-copy.unit.test.ts`): no claim about our standing, no
 * figure we made up. What the slip shows is the market's own rate, and it says so.
 */
export interface HomeWords {
  readonly skip: string;
  readonly nav: { readonly label: string; readonly how: string; readonly prices: string; readonly own: string; readonly questions: string; readonly signIn: string; readonly language: string };
  readonly hero: {
    /** The two lines set large on a computer. */
    readonly slogan: readonly [string, string];
    readonly lede: string;
    readonly title: { readonly sell: string; readonly buy: string };
    readonly amount: { readonly sell: string; readonly buy: string };
    readonly get: { readonly sell: string; readonly buy: string };
    /** Under the figure: whose rate it is, and — where there is room for it — what comes next. */
    readonly note: { readonly about: string; readonly held: string };
    /** Over the key in the hand: what the visitor's own side of the deal is safe by. A computer reads it in the lede. */
    readonly promise: { readonly sell: string; readonly buy: string };
    /** In the figure's place while the market's rate is not known. */
    readonly noRate: string;
    readonly noRateNote: string;
    readonly go: { readonly sell: string; readonly buy: string };
    /** The other direction: on the slip, and beside the headline. */
    readonly turn: { readonly sell: string; readonly buy: string };
    readonly turnShort: { readonly sell: string; readonly buy: string };
    readonly empty: string;
    readonly bat: string;
    readonly rails: string;
    readonly picture: string;
    /** What the strip at the foot of a phone's screen is, for whoever hears the page. */
    readonly bar: string;
  };
  /** One deal in four lines, as the side the visitor is on lives it. */
  readonly how: {
    readonly title: { readonly sell: string; readonly buy: string };
    readonly lines: { readonly sell: readonly (readonly [string, string])[]; readonly buy: readonly (readonly [string, string])[] };
    readonly note: string;
  };
  /** Who is behind the robot: Arjun, as `/about` has him. `note` says what he is without saying he or she. */
  readonly people: { readonly title: string; readonly body: string; readonly name: string; readonly stamp: string; readonly note: string; readonly photo: string };
  readonly own: { readonly title: string; readonly body: string; readonly key: string };
  readonly prices: { readonly title: string; readonly sell: string; readonly buy: string; readonly note: string; readonly none: string; readonly more: string };
  readonly large: { readonly title: string; readonly body: string; readonly more: string };
  readonly app: {
    readonly title: string;
    readonly body: string;
    readonly android: string;
    readonly iphone: string;
    /** On the slip at the foot of a phone's screen. */
    readonly offer: { readonly line: string; readonly get: string; readonly later: string };
    /** How it gets onto an iPhone. The menu's own words stay as Safari writes them. */
    readonly steps: { readonly title: string; readonly lines: readonly [string, string, string]; readonly open: string; readonly close: string };
  };
  readonly faq: { readonly title: string; readonly all: string; readonly items: readonly (readonly [string, string])[]; readonly ask: string };
  /** The last word, on two lines. */
  readonly last: readonly [string, string];
  readonly footer: {
    readonly guides: string;
    readonly follow: string;
    readonly more: string;
    readonly signIn: string;
    /** The page about INRP2P itself (`/about`). */
    readonly about: string;
    readonly traders: string;
    readonly partners: string;
    readonly open: string;
    /** INRP2P's own accounts, in the order of `OWN_ACCOUNTS`. */
    readonly accounts: readonly string[];
    readonly notes: readonly [string, string, string];
  };
}

const en: HomeWords = {
  skip: 'Skip to content',
  nav: { label: 'Pages', how: 'How it works', prices: 'Prices', own: 'Your own window', questions: 'Questions', signIn: 'Sign in', language: 'Language' },
  hero: {
    slogan: ['Give USDT.', 'Get rupees.'],
    lede: 'Sell USDT and get rupees in your own bank. Bhai holds the USDT until you have seen the money.',
    title: { sell: 'Sell USDT for rupees', buy: 'Buy USDT with rupees' },
    amount: { sell: 'You sell', buy: 'You buy' },
    get: { sell: 'You get', buy: 'You pay' },
    note: { about: 'About this much at today’s rate.', held: 'Bhai holds your exact price before you agree.' },
    promise: { sell: 'Bhai holds your USDT until the rupees are in your bank.', buy: 'The USDT is locked with Bhai before you pay a rupee.' },
    noRate: 'Bhai tells you the price',
    noRateNote: 'Ask him: he holds your exact price before you agree.',
    go: { sell: 'Sell {amount} USDT', buy: 'Buy {amount} USDT' },
    turn: { sell: 'I want to sell USDT', buy: 'I want to buy USDT' },
    turnShort: { sell: 'Sell USDT', buy: 'Buy USDT' },
    empty: 'How much USDT? Type it on the slip.',
    bat: 'Bat for India',
    rails: 'Paid by',
    picture: 'Bhai, INRP2P’s robot, at his cash window',
    bar: 'Your deal',
  },
  how: {
    title: { sell: 'Four lines, and the money is yours', buy: 'Four lines, and the USDT is yours' },
    lines: {
      sell: [
        ['You take the price', 'It is held for you and does not change.'],
        ['Bhai locks your USDT', 'In an address made for this deal alone.'],
        ['The buyer pays you', 'By UPI, IMPS, NEFT or RTGS, from an account in their own name.'],
        ['You see the money, you tear the slip', 'Only then does the USDT leave.'],
      ],
      buy: [
        ['You take the price', 'It is held for you and does not change.'],
        ['Bhai locks the seller’s USDT', 'In an address made for this deal alone.'],
        ['You pay the seller', 'By UPI, IMPS, NEFT or RTGS, from your own bank account.'],
        ['They see the money, the USDT is yours', 'It goes straight to your wallet.'],
      ],
    },
    note: 'An example. Your slip prints your own times.',
  },
  people: {
    title: 'The people behind Bhai',
    body: 'Bhai is a robot. If something goes wrong in a deal, a person at INRP2P looks at the bank’s evidence and decides. The USDT stays locked until then.',
    name: ABOUT_WORDS.answers.arjun.name,
    stamp: ABOUT_WORDS.answers.arjun.stamp,
    note: ABOUT_WORDS.answers.arjun.note,
    photo: ABOUT_WORDS.answers.arjun.photo,
  },
  own: { title: 'Your own window', body: 'Your name on the sign, your prices, your shutter. Earn {margin} on every USDT you sell.', key: 'Open my window' },
  prices: {
    title: 'Today’s price',
    sell: 'You sell 1 USDT',
    buy: 'You buy 1 USDT',
    note: 'The market’s rate right now. It moves; the price on your slip does not.',
    none: 'The market’s rate is being read. Ask for a price and Bhai gets you one.',
    more: 'See how it is worked out',
  },
  large: { title: 'A large amount?', body: 'One price for all of it, however much it is, with the same slip and the same tear.', more: 'How a large deal goes' },
  app: {
    title: 'Bhai on your phone',
    body: 'He tells you the moment the rupees move. You can put the phone away.',
    android: 'Android',
    iphone: 'iPhone',
    offer: { line: 'Your deals, one tap away', get: 'Get', later: 'Not now' },
    steps: {
      title: 'Bhai on your iPhone',
      lines: ['Open INRP2P in Safari', 'Tap Share. Not there? Look under •••', 'Choose Add to Home Screen'],
      open: 'Open in Safari',
      close: 'Close',
    },
  },
  faq: {
    title: 'People ask Bhai',
    all: 'More questions',
    items: [
      ['What if the rupees don’t come?', 'If the time on the slip runs out, your USDT goes back to you. If the other side says they paid and you see nothing, say so on the slip: the USDT stays locked, and INRP2P decides on the bank’s evidence.'],
      ['Can someone show me a fake screenshot?', 'They can. That is why nothing leaves until you have looked in your bank and torn the slip.'],
      ['What does it cost?', 'The market’s rate, and one line more: the network fee, what TRON charges for this deal’s escrow and its transfers. Both are on your slip before you agree. If a sale is cancelled after you send USDT, it comes back less its own network fee, shown before you send.'],
      ['Can a P2P deal get my bank account frozen?', 'Most freezes start with rupees from someone you never dealt with. Here the rupees must come from the other side’s own bank account, added before the deal. Rupees from any other account or name are refused and sent back.'],
      ['Who is on the other side of my deal?', 'A trader INRP2P reviewed before their first deal. INRP2P sets your price and holds the USDT; the trader pays you, or is paid by you, bank to bank.'],
      ['Where is my USDT while the deal runs?', 'In an escrow address made for that one deal. Only INRP2P can move it, and only where the deal says: to you, to the trader, or back where it came from.'],
      ['How do I pay and get paid in rupees?', 'From and to your own bank account, by UPI, IMPS, NEFT or RTGS. You add the account once, before your first deal. The rupees never pass through INRP2P.'],
      ['Which network is the USDT on?', 'TRON (TRC20). Send only to the escrow address shown on your slip: a TRON transfer cannot be recalled once it is final.'],
      ['How do I start?', 'Open an account with an email code or Telegram, add your bank account and your wallet once, and ask for your first price. You decide after you see it.'],
      ['Can I earn on INRP2P as a trader?', 'Yes: open your own window. You set your margin over the market — traders in India commonly work at {margin} — and INRP2P takes {fee} of each deal, with its escrow on every one. You also get your own page, deal links, a team and Telegram alerts.'],
    ],
    ask: 'Ask our CEO on Telegram',
  },
  last: ['No line.', 'No lunch break.'],
  footer: {
    guides: 'Guides',
    follow: 'Follow INRP2P',
    more: 'More',
    signIn: FOOTER.links.signIn,
    about: FOOTER.links.about,
    traders: OWN_DESK.nav,
    partners: FOOTER.links.partners,
    open: ONBOARDING.label,
    accounts: OWN_ACCOUNTS.map((a) => a.label),
    notes: [FOOTER_NOTE, FOOTER.risk, FOOTER.marks],
  },
};

const hi: HomeWords = {
  skip: 'सीधे पेज पर जाएँ',
  nav: { label: 'पेज', how: 'कैसे होता है', prices: 'भाव', own: 'आपकी अपनी खिड़की', questions: 'सवाल', signIn: 'साइन इन', language: 'भाषा' },
  hero: {
    slogan: ['USDT दो,', 'रुपये लो।'],
    lede: 'USDT बेचें और रुपये सीधे अपने बैंक में पाएँ। जब तक आप पैसा देख नहीं लेते, USDT भाई के पास रहते हैं।',
    title: { sell: 'USDT बेचें, रुपये पाएँ', buy: 'रुपये दें, USDT पाएँ' },
    amount: { sell: 'आप बेचेंगे', buy: 'आप ख़रीदेंगे' },
    get: { sell: 'आपको मिलेंगे', buy: 'आप देंगे' },
    note: { about: 'आज के भाव से लगभग इतना।', held: 'हाँ कहने से पहले भाई आपका पक्का भाव रोककर रखता है।' },
    promise: { sell: 'जब तक रुपये आपके बैंक में न आएँ, USDT भाई के पास रहते हैं।', buy: 'आप रुपये भेजें, उससे पहले USDT भाई के पास लॉक हो जाते हैं।' },
    noRate: 'भाव भाई बताएगा',
    noRateNote: 'पूछ लीजिए: आपके हाँ कहने से पहले भाई पक्का भाव रोक कर रखता है।',
    go: { sell: '{amount} USDT बेचें', buy: '{amount} USDT ख़रीदें' },
    turn: { sell: 'मुझे USDT बेचना है', buy: 'मुझे USDT ख़रीदना है' },
    turnShort: { sell: 'USDT बेचें', buy: 'USDT ख़रीदें' },
    empty: 'कितने USDT? पर्ची पर लिखें।',
    bat: 'मैच खेलें',
    rails: 'पेमेंट',
    picture: 'INRP2P का रोबोट भाई, अपनी खिड़की पर',
    bar: 'आपका सौदा',
  },
  how: {
    title: { sell: 'चार लाइनें, और पैसा आपका', buy: 'चार लाइनें, और USDT आपके' },
    lines: {
      sell: [
        ['आप भाव लेते हैं', 'यह आपके लिए पक्का रहता है, बदलता नहीं।'],
        ['भाई आपके USDT लॉक करता है', 'ऐसे पते में, जो सिर्फ़ इसी सौदे का है।'],
        ['ख़रीदार आपको पैसे भेजता है', 'UPI, IMPS, NEFT या RTGS से, अपने ही नाम के खाते से।'],
        ['आप पैसा देखते हैं, पर्ची फाड़ते हैं', 'USDT तभी जाते हैं।'],
      ],
      buy: [
        ['आप भाव लेते हैं', 'यह आपके लिए पक्का रहता है, बदलता नहीं।'],
        ['भाई विक्रेता के USDT लॉक करता है', 'ऐसे पते में, जो सिर्फ़ इसी सौदे का है।'],
        ['आप विक्रेता को पैसे भेजते हैं', 'UPI, IMPS, NEFT या RTGS से, अपने ही बैंक खाते से।'],
        ['विक्रेता को पैसे दिखते ही USDT आपके', 'सीधे आपके वॉलेट में आते हैं।'],
      ],
    },
    note: 'यह एक मिसाल है। आपकी पर्ची पर आपका अपना समय छपता है।',
  },
  people: {
    title: 'भाई के पीछे इंसान हैं',
    body: 'भाई रोबोट है। सौदे में कुछ गड़बड़ हो, तो INRP2P में बैठा इंसान बैंक के सबूत देखकर फ़ैसला करता है। तब तक USDT लॉक रहते हैं।',
    name: 'अर्जुन',
    stamp: 'इंसान',
    note: 'INRP2P में डायरेक्टर। बेंगलुरु, भारत से।',
    photo: 'अर्जुन, INRP2P में डायरेक्टर',
  },
  own: { title: 'आपकी अपनी खिड़की', body: 'बोर्ड पर आपका नाम, आपके भाव, आपका शटर। हर USDT पर {margin} कमाएँ।', key: 'मेरी खिड़की खोलें' },
  prices: {
    title: 'आज का भाव',
    sell: '1 USDT बेचने पर',
    buy: '1 USDT ख़रीदने पर',
    note: 'यह अभी का बाज़ार भाव है और बदलता रहता है। आपकी पर्ची का भाव नहीं बदलता।',
    none: 'बाज़ार का भाव देखा जा रहा है। भाव माँगें, भाई लाकर देगा।',
    more: 'भाव कैसे बनता है',
  },
  large: { title: 'बड़ी रकम है?', body: 'कितनी भी बड़ी हो, पूरी रकम का एक ही भाव। वही पर्ची, वही तरीक़ा।', more: 'बड़ा सौदा कैसे होता है' },
  app: {
    title: 'भाई आपके फ़ोन में',
    body: 'रुपये आते-जाते ही भाई आपको बताता है। फ़ोन जेब में रख सकते हैं।',
    android: 'Android',
    iphone: 'iPhone',
    offer: { line: 'आपके सौदे, बस एक टैप पर', get: 'पाएँ', later: 'अभी नहीं' },
    steps: {
      title: 'भाई आपके iPhone में',
      lines: ['Safari में INRP2P खोलें', 'Share दबाएँ। न दिखे, तो ••• में देखें', 'Add to Home Screen चुनें'],
      open: 'Safari में खोलें',
      close: 'बंद करें',
    },
  },
  faq: {
    title: 'लोग भाई से पूछते हैं',
    all: 'और सवाल',
    items: [
      ['रुपये न आएँ तो?', 'पर्ची पर लिखा समय निकल जाए, तो आपके USDT आपको वापस मिलते हैं। सामने वाला कहे कि भेज दिए और आपको दिखें नहीं, तो पर्ची पर यही बताएँ: USDT लॉक रहते हैं और INRP2P बैंक के सबूत देखकर फ़ैसला करता है।'],
      ['कोई नक़ली स्क्रीनशॉट दिखाए तो?', 'दिखा सकता है। इसीलिए जब तक आप बैंक देखकर पर्ची नहीं फाड़ते, कुछ नहीं जाता।'],
      ['ख़र्च कितना है?', 'बाज़ार का भाव, और एक लाइन और: नेटवर्क फ़ीस, जो TRON इस सौदे के लॉक और ट्रांसफ़र के लिए लेता है। दोनों हाँ कहने से पहले पर्ची पर लिखे होते हैं। USDT भेजने के बाद सौदा रद्द हो, तो वे अपनी नेटवर्क फ़ीस काटकर वापस आते हैं, और वह भी भेजने से पहले दिखती है।'],
      ['क्या P2P से मेरा बैंक खाता फ़्रीज़ हो सकता है?', 'ज़्यादातर खाते तब फ़्रीज़ होते हैं, जब पैसा किसी अनजान से आता है। यहाँ रुपये सामने वाले के अपने बैंक खाते से ही आने चाहिए, जो सौदे से पहले जोड़ा गया हो। किसी और खाते या नाम से आए रुपये लौटा दिए जाते हैं।'],
      ['मेरे सामने कौन होता है?', 'ऐसा ट्रेडर, जिसे पहले सौदे से पहले INRP2P ने परखा है। भाव INRP2P देता है और USDT वही रोककर रखता है; रुपये ट्रेडर और आपके बीच, बैंक से बैंक जाते हैं।'],
      ['सौदे के दौरान मेरे USDT कहाँ रहते हैं?', 'उस पते में, जो सिर्फ़ उसी सौदे के लिए बना है। उन्हें सिर्फ़ INRP2P आगे भेज सकता है, और वहीं, जहाँ सौदा कहे: आपको, ट्रेडर को, या जहाँ से आए थे वहीं वापस।'],
      ['रुपये कैसे देने और लेने हैं?', 'अपने ही बैंक खाते से और अपने ही खाते में: UPI, IMPS, NEFT या RTGS से। खाता एक बार, पहले सौदे से पहले जोड़ा जाता है। रुपये INRP2P से होकर नहीं जाते।'],
      ['USDT किस नेटवर्क पर हैं?', 'TRON (TRC20)। सिर्फ़ अपनी पर्ची पर लिखे पते पर भेजें: TRON पर भेजा हुआ वापस नहीं मँगाया जा सकता।'],
      ['शुरू कैसे करूँ?', 'ईमेल कोड या Telegram से खाता खोलें, अपना बैंक खाता और वॉलेट एक बार जोड़ें और पहला भाव माँगें। भाव देखकर ही तय करें।'],
      ['क्या मैं INRP2P पर ट्रेडर बनकर कमा सकता हूँ?', 'हाँ, अपनी खिड़की खोलें। बाज़ार के ऊपर अपना मार्जिन आप तय करते हैं — भारत में ट्रेडर आम तौर पर {margin} पर काम करते हैं — और INRP2P हर सौदे का {fee} लेता है। साथ में आपका अपना पेज, सौदे के लिंक, टीम और Telegram अलर्ट।'],
    ],
    ask: 'Telegram पर हमारे CEO से पूछें',
  },
  last: ['न लाइन,', 'न लंच ब्रेक।'],
  footer: {
    guides: 'गाइड',
    follow: 'INRP2P से जुड़ें',
    more: 'और',
    signIn: 'साइन इन',
    about: 'INRP2P कौन चलाता है',
    traders: 'ट्रेडरों के लिए',
    partners: 'OTC डेस्क और पार्टनर के लिए',
    open: 'खाता खोलें',
    accounts: ['आधिकारिक चैनल', 'ट्रेडर और लिक्विडिटी', 'CEO को सीधे लिखें', 'YouTube पर INRP2P', 'YouTube पर भाई', 'LinkedIn पर INRP2P'],
    notes: [
      'INRP2P Exchange अपने ग्राहकों और जाँचे हुए ट्रेडरों के हर सौदे में USDT एस्क्रो में रखता है। इस साइट पर कुछ भी ऑफ़र, पक्का भाव या सलाह नहीं है: यहाँ दिखे भाव बाज़ार के हैं, और पक्का भाव वही है जो किसी एक सौदे के लिए दिया जाए।',
      'TRON पर भेजे USDT पक्के हो जाने के बाद वापस नहीं बुलाए जा सकते। USDT सिर्फ़ अपने सौदे में दिखे एस्क्रो पते पर भेजें।',
      'USDT, Tether का जारी किया टोकन है। TRON और TRC20 उस नेटवर्क के नाम हैं जिस पर वह भेजा जाता है। इनमें से कोई भी INRP2P से जुड़ा नहीं है।',
    ],
  },
};

const hg: HomeWords = {
  skip: 'Seedha page par jaayein',
  nav: { label: 'Pages', how: 'Kaise hota hai', prices: 'Rate', own: 'Aapki apni khidki', questions: 'Sawaal', signIn: 'Sign in', language: 'Language' },
  hero: {
    slogan: ['USDT do,', 'rupaye lo.'],
    lede: 'USDT bechein aur rupaye seedhe apne bank mein paayein. Jab tak aap paisa dekh nahi lete, USDT Bhai ke paas rehte hain.',
    title: { sell: 'USDT do, rupaye lo', buy: 'Rupaye do, USDT lo' },
    amount: { sell: 'Aap bechenge', buy: 'Aap kharidenge' },
    get: { sell: 'Aapko milenge', buy: 'Aap denge' },
    note: { about: 'Aaj ke rate se lagbhag itna.', held: 'Haan kehne se pehle Bhai aapka pakka rate rok kar rakhta hai.' },
    promise: { sell: 'Jab tak rupaye aapke bank mein na aayein, USDT Bhai ke paas rehte hain.', buy: 'Aap rupaye bhejein, usse pehle USDT Bhai ke paas lock ho jaate hain.' },
    noRate: 'Rate Bhai bataayega',
    noRateNote: 'Pooch lijiye: haan kehne se pehle Bhai aapka pakka rate rok kar rakhta hai.',
    go: { sell: '{amount} USDT bechein', buy: '{amount} USDT kharidein' },
    turn: { sell: 'Mujhe USDT bechna hai', buy: 'Mujhe USDT kharidna hai' },
    turnShort: { sell: 'USDT bechein', buy: 'USDT kharidein' },
    empty: 'Kitne USDT? Parchi par likhein.',
    bat: 'Match khelein',
    rails: 'Payment',
    picture: 'INRP2P ka robot Bhai, apni khidki par',
    bar: 'Aapki deal',
  },
  how: {
    title: { sell: 'Chaar line, aur paisa aapka', buy: 'Chaar line, aur USDT aapke' },
    lines: {
      sell: [
        ['Aap price lete hain', 'Yeh aapke liye pakka rehta hai, badalta nahi.'],
        ['Bhai aapke USDT lock karta hai', 'Aise address mein jo sirf isi deal ka hai.'],
        ['Buyer aapko paise bhejta hai', 'UPI, IMPS, NEFT ya RTGS se, apne hi naam ke account se.'],
        ['Aap paisa dekhte hain, parchi phaadte hain', 'USDT tabhi jaate hain.'],
      ],
      buy: [
        ['Aap price lete hain', 'Yeh aapke liye pakka rehta hai, badalta nahi.'],
        ['Bhai seller ke USDT lock karta hai', 'Aise address mein jo sirf isi deal ka hai.'],
        ['Aap seller ko paise bhejte hain', 'UPI, IMPS, NEFT ya RTGS se, apne hi bank account se.'],
        ['Seller ko paise dikhte hi USDT aapke', 'Seedhe aapke wallet mein aate hain.'],
      ],
    },
    note: 'Yeh ek example hai. Aapki parchi par aapka apna time chhapta hai.',
  },
  people: {
    title: 'Bhai ke peeche insaan hain',
    body: 'Bhai robot hai. Deal mein kuch gadbad ho, toh INRP2P mein baitha insaan bank ke saboot dekhkar faisla karta hai. Tab tak USDT lock rehte hain.',
    name: 'Arjun',
    stamp: 'Insaan',
    note: 'INRP2P mein Director. Bengaluru, India se.',
    photo: 'Arjun, INRP2P mein Director',
  },
  own: { title: 'Aapki apni khidki', body: 'Board par aapka naam, aapke rate, aapka shutter. Har USDT par {margin} kamaayein.', key: 'Meri khidki kholein' },
  prices: {
    title: 'Aaj ka rate',
    sell: '1 USDT bechne par',
    buy: '1 USDT kharidne par',
    note: 'Yeh abhi ka market rate hai aur badalta rehta hai. Aapki parchi ka rate nahi badalta.',
    none: 'Market ka rate dekha ja raha hai. Price maangein, Bhai laakar dega.',
    more: 'Rate kaise banta hai',
  },
  large: { title: 'Badi amount hai?', body: 'Kitni bhi badi ho, poori amount ka ek hi rate. Wahi parchi, wahi tareeka.', more: 'Badi deal kaise hoti hai' },
  app: {
    title: 'Bhai aapke phone mein',
    body: 'Rupaye aate-jaate hi Bhai aapko bata deta hai. Phone jeb mein rakh sakte hain.',
    android: 'Android',
    iphone: 'iPhone',
    offer: { line: 'Aapki deals, bas ek tap par', get: 'Lein', later: 'Abhi nahi' },
    steps: {
      title: 'Bhai aapke iPhone mein',
      lines: ['Safari mein INRP2P kholein', 'Share dabayein. Na dikhe, toh ••• mein dekhein', 'Add to Home Screen chunein'],
      open: 'Safari mein kholein',
      close: 'Band karein',
    },
  },
  faq: {
    title: 'Log Bhai se poochte hain',
    all: 'Aur sawaal',
    items: [
      ['Rupaye na aayein toh?', 'Parchi ka time nikal jaaye, toh aapke USDT aapko wapas milte hain. Saamne wala kahe ki bhej diye aur aapko dikhein nahi, toh parchi par yahi bataayein: USDT lock rehte hain aur INRP2P bank ke saboot dekhkar faisla karta hai.'],
      ['Koi fake screenshot dikhaye toh?', 'Dikha sakta hai. Isiliye jab tak aap bank dekhkar parchi nahi phaadte, kuch nahi jaata.'],
      ['Kharcha kitna hai?', 'Market ka rate, aur ek line aur: network fee, jo TRON is deal ke lock aur transfer ke liye leta hai. Dono haan kehne se pehle parchi par likhe hote hain. USDT bhejne ke baad deal cancel ho, toh woh apni network fee kaat kar wapas aate hain, aur woh bhi bhejne se pehle dikhti hai.'],
      ['Kya P2P se mera bank account freeze ho sakta hai?', 'Zyadatar account tab freeze hote hain jab paisa kisi anjaan se aata hai. Yahan rupaye saamne wale ke apne bank account se hi aane chahiye, jo deal se pehle joda gaya ho. Kisi aur account ya naam se aaye rupaye lauta diye jaate hain.'],
      ['Mere saamne kaun hota hai?', 'Aisa trader jise pehli deal se pehle INRP2P ne parkha hai. Rate INRP2P deta hai aur USDT wahi rok kar rakhta hai; rupaye trader aur aapke beech, bank se bank jaate hain.'],
      ['Deal ke dauraan mere USDT kahan rehte hain?', 'Us address mein jo sirf usi deal ke liye bana hai. Unhe sirf INRP2P aage bhej sakta hai, aur wahin jahan deal kahe: aapko, trader ko, ya jahan se aaye the wahin wapas.'],
      ['Rupaye kaise dene aur lene hain?', 'Apne hi bank account se aur apne hi account mein: UPI, IMPS, NEFT ya RTGS se. Account ek baar, pehli deal se pehle joda jaata hai. Rupaye INRP2P se hokar nahi jaate.'],
      ['USDT kis network par hain?', 'TRON (TRC20). Sirf apni parchi par likhe address par bhejein: TRON par bheja hua wapas nahi mangaya ja sakta.'],
      ['Shuru kaise karoon?', 'Email code ya Telegram se account kholein, apna bank account aur wallet ek baar jodein aur pehla price maangein. Price dekhkar hi tay karein.'],
      ['Kya main INRP2P par trader bankar kama sakta hoon?', 'Haan, apni khidki kholein. Market ke upar apna margin aap tay karte hain — India mein trader aam taur par {margin} par kaam karte hain — aur INRP2P har deal ka {fee} leta hai. Saath mein aapka apna page, deal links, team aur Telegram alerts.'],
    ],
    ask: 'Telegram par hamare CEO se poochein',
  },
  last: ['Na line,', 'na lunch break.'],
  footer: {
    guides: 'Guides',
    follow: 'INRP2P se judein',
    more: 'Aur',
    signIn: 'Sign in',
    about: 'INRP2P kaun chalata hai',
    traders: 'Traders ke liye',
    partners: 'OTC desks aur partners ke liye',
    open: 'Account kholein',
    accounts: ['Official channel', 'Traders aur liquidity', 'CEO ko seedha likhein', 'YouTube par INRP2P', 'YouTube par Bhai', 'LinkedIn par INRP2P'],
    notes: [
      'INRP2P Exchange apne clients aur jaanche hue traders ki har deal mein USDT escrow mein rakhta hai. Is site par kuch bhi offer, pakka rate ya salah nahi hai: yahan dikhe rate market ke hain, aur pakka rate wahi hai jo kisi ek deal ke liye diya jaaye.',
      'TRON par bheje USDT final hone ke baad wapas nahi bulaye ja sakte. USDT sirf apni deal mein dikhe escrow address par bhejein.',
      'USDT, Tether ka jaari kiya token hai. TRON aur TRC20 us network ke naam hain jis par woh bheja jata hai. Inmein se koi bhi INRP2P se juda nahi hai.',
    ],
  },
};

export const HOME_WORDS: Record<Lang, HomeWords> = { en, hi, hg };
