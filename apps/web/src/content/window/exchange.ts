import type { Lang } from '../../i18n/lang.ts';

/** One fact said for a seller and for a buyer. */
export interface Sides {
  readonly sell: string;
  readonly buy: string;
}
/** What Bhai says at a moment: a short line for his lights, in the letters they have, and the same in words. */
export interface Says {
  readonly led: string;
  readonly line: string;
}

/**
 * What the sell and buy slip says in every state it can be in (DECISIONS D-47). Names in braces are filled in where the
 * line is drawn; `{other}` is the other side of the deal, `buyer` for a seller and the reverse.
 *
 * Nothing here promises a time or a price nobody has given: a market rate is called about, a price is a price once Bhai
 * holds it, and a time is printed only when the server named it.
 */
export interface ExchangeWords {
  readonly page: string;
  readonly tabs: Sides;
  readonly other: Sides;
  readonly form: {
    readonly amount: Sides;
    readonly get: Sides;
    readonly exact: Sides;
    readonly about: string;
    readonly rupees: Sides;
    readonly how: string;
    readonly quick: string;
    readonly when: string;
    readonly now: string;
    readonly own: string;
    readonly each: string;
    readonly market: string;
    readonly noRate: string;
    readonly session: Sides;
    readonly sessionNow: Sides;
    readonly ownLabel: Sides;
    readonly ownUnit: string;
    readonly ownLine: string;
    readonly to: Sides;
    readonly change: string;
    readonly manage: string;
    readonly addBank: string;
    readonly addWallet: string;
    readonly addPay: string;
    readonly addNote: string;
    readonly payNote: string;
    readonly admin: string;
    readonly payFrom: string;
    readonly payFromMore: string;
    readonly missing: string;
    readonly missingOwn: string;
    readonly go: string;
    readonly goSession: string;
    readonly goOwn: string;
    readonly goBank: string;
    readonly goWallet: string;
    readonly sending: string;
    readonly clear: string;
    readonly pad: string;
    readonly secure: string;
    readonly secureNote: string;
    /** The same for whoever came in with Telegram and has no email here yet: that Telegram is not a second way. */
    readonly secureNoteEmail: string;
    readonly secureKey: string;
  };
  readonly notice: {
    readonly nobody: string;
    readonly again: string;
    readonly declined: string;
    readonly running: string;
    readonly open: string;
  };
  readonly quote: {
    readonly title: string;
    readonly get: Sides;
    readonly rate: string;
    readonly until: string;
    readonly network: string;
    readonly asked: string;
    readonly still: string;
    readonly next: Sides;
    readonly go: Sides;
    readonly no: string;
    readonly noAsk: string;
    readonly noYes: string;
    readonly noKeep: string;
    readonly cannot: string;
  };
  readonly asking: {
    readonly title: string;
    readonly gathering: string;
    readonly gatheringNote: string;
    readonly best: string;
    readonly bestNote: string;
    readonly here: string;
    readonly hereNote: string;
    readonly expired: string;
    readonly expiredLine: string;
    readonly expiredNote: string;
    readonly reprice: string;
  };
  readonly wait: {
    readonly to: string;
    readonly about: string;
    readonly slip: string;
    readonly slipNote: string;
    readonly first: string;
    readonly firstNote: string;
    readonly line: string;
    readonly now: string;
    readonly closes: string;
    readonly closesNote: string;
    readonly today: string;
    readonly tomorrow: string;
    readonly keep: string;
    readonly for: readonly [string, string, string, string];
    readonly paused: string;
    readonly pausedNote: string;
    readonly rest: string;
    readonly restTelegram: string;
    readonly restPhone: string;
    readonly restEmail: string;
    readonly restNone: string;
    readonly setPrice: string;
    readonly close: string;
    readonly closeAsk: string;
    readonly closeYes: string;
    readonly closeKeep: string;
    readonly maker: string;
    readonly makerHalf: string;
    readonly makerNote: string;
    readonly night: string;
    readonly start: string;
    readonly askNext: string;
    readonly notThis: string;
    readonly taker: string;
    readonly takerNote: string;
    readonly takerNight: string;
    readonly missed: string;
    readonly missedNote: string;
    readonly still: string;
    readonly ready: string;
    readonly readyKey: Sides;
    readonly middle: string;
    readonly middleKey: string;
    readonly middleOr: Sides;
    readonly near: string;
    readonly nearKey: string;
    readonly yours: string;
    readonly marketIs: string;
    readonly theirs: string;
    readonly give: Sides;
    readonly half: string;
    readonly seat: string;
    readonly seatNow: string;
    readonly seatIn: string;
    readonly seatEmpty: string;
    readonly seatBound: Sides;
    readonly seatKey: string;
    readonly seatNote: string;
    readonly seated: string;
    readonly seatedNow: string;
    readonly seatedNote: Sides;
    readonly leave: string;
    readonly call: string;
    readonly callNote: string;
    readonly callPhone: string;
    readonly callTelegram: string;
    readonly callOpen: string;
    readonly callStart: string;
    readonly callBlocked: string;
    readonly part: string;
    readonly partKey: Sides;
    readonly partNote: string;
  };
  readonly bhai: {
    readonly hello: Says;
    readonly idle: Says;
    readonly memory: Says;
    readonly quote: Says;
    readonly quoteView: Says;
    readonly asking: Says;
    readonly expired: Says;
    readonly waiting: Says;
    readonly offer: Says;
    readonly maker: Says;
    readonly taker: Says;
    readonly missed: Says;
    readonly seat: Says;
    readonly seated: Says;
  };
}

const en: ExchangeWords = {
  page: 'Sell and buy',
  tabs: { sell: 'Sell', buy: 'Buy' },
  other: { sell: 'buyer', buy: 'seller' },
  form: {
    amount: { sell: 'You sell, USDT', buy: 'You buy, USDT' },
    get: { sell: 'You get about', buy: 'You pay about' },
    exact: { sell: 'You get', buy: 'You pay' },
    about: 'about',
    rupees: { sell: 'You get, rupees', buy: 'You pay, rupees' },
    how: 'How much?',
    quick: 'Quick amounts in USDT',
    when: 'When',
    now: 'NOW',
    own: 'MY PRICE',
    each: 'About ₹{rate} each',
    market: 'today’s market',
    noRate: 'Bhai tells you the price',
    session: { sell: 'At {time} buyers and sellers meet. Bhai matches you with the best buyer, never below ₹{bound}.', buy: 'At {time} buyers and sellers meet. Bhai matches you with the best seller, never above ₹{bound}.' },
    sessionNow: { sell: 'Buyers and sellers are meeting right now. Bhai matches you with the best buyer, never below ₹{bound}.', buy: 'Buyers and sellers are meeting right now. Bhai matches you with the best seller, never above ₹{bound}.' },
    ownLabel: { sell: 'Not below', buy: 'Not above' },
    ownUnit: 'for 1 USDT',
    ownLine: 'Bhai looks for it for a day. You can stop him any time.',
    to: { sell: 'Rupees come to', buy: 'USDT comes to' },
    change: 'Change',
    manage: 'Manage',
    addBank: 'Add the bank your rupees go to',
    addWallet: 'Add the wallet your USDT goes to',
    addPay: 'Add the bank you pay from',
    addNote: 'It takes a minute. Your slip stays here.',
    payNote: 'The seller takes rupees only from an account in your name.',
    admin: 'An administrator of {name} adds it.',
    payFrom: 'You pay from {account}',
    payFromMore: 'You pay from {account}, or another account of yours',
    missing: 'How much? Type it on the slip.',
    missingOwn: 'Write your price for 1 USDT.',
    go: 'Get my price',
    goSession: 'Keep me a place for {time}',
    goOwn: 'Ask for ₹{rate}',
    goBank: 'Add my bank',
    goWallet: 'Add my wallet',
    sending: 'Bhai is asking',
    clear: 'Delete',
    pad: 'Number keys',
    secure: 'First, protect your account',
    secureNote: 'Your Telegram or an authenticator app confirms every change to where you are paid.',
    secureNoteEmail: 'Your email or an authenticator app confirms every change to where you are paid.',
    secureKey: 'Set it up',
  },
  notice: {
    nobody: 'Nobody took your last slip. Your USDT never moved.',
    again: 'Look again',
    declined: 'Slip {ref} did not get a price.',
    running: 'Your deal {ref} is running.',
    open: 'Open it',
  },
  quote: {
    title: 'Bhai holds this price',
    get: { sell: 'to {to}, for your {usdt} USDT', buy: 'you pay this, and {usdt} USDT comes to {to}' },
    rate: '1 USDT',
    until: 'Held until',
    network: 'TRON’s fee, already counted',
    asked: 'You asked for',
    still: 'Nothing has moved yet',
    next: {
      sell: 'When you press the key, Bhai gives you an address made for this deal alone. You send the USDT there, and the buyer pays your bank.',
      buy: 'When you press the key, the seller’s USDT is locked for you. Then you pay, from your own account.',
    },
    go: { sell: 'Sell {usdt} USDT', buy: 'Buy {usdt} USDT' },
    no: 'Not this price',
    noAsk: 'Let this price go? Your slip stays open for a new one.',
    noYes: 'Let it go',
    noKeep: 'Keep it',
    cannot: 'Only someone with the right to accept can take this price.',
  },
  asking: {
    title: 'Bhai is asking for a price',
    gathering: 'Bhai is comparing prices',
    gatheringNote: 'A larger amount takes a moment longer.',
    best: 'The best one comes here',
    bestNote: 'by itself, no need to reload',
    here: 'Your price comes here',
    hereNote: 'by itself, no need to reload',
    expired: 'That price ran out',
    expiredLine: '₹{rate} was held until {time}',
    expiredNote: 'Bhai has told the traders. A new price comes here by itself.',
    reprice: 'Get a new price',
  },
  wait: {
    to: 'to {to}',
    about: 'to {to}, about {about} at today’s market',
    slip: 'Traders have your slip',
    slipNote: 'nobody sees your name or bank yet',
    first: 'Waiting for the first price',
    firstNote: 'you take it or you don’t',
    line: '{online} traders are online, you are number {place}',
    now: 'now',
    closes: 'the slip closes at {time}',
    closesNote: 'your USDT never moved',
    today: 'today',
    tomorrow: 'tomorrow',
    keep: 'Keep it open for',
    for: ['1 hour', '1 day', '3 days', '1 week'],
    paused: 'Prices are paused for a moment',
    pausedNote: 'Your slip gets its price the moment the market is back.',
    rest: 'No need to wait here',
    restTelegram: 'Bhai writes to you on Telegram when the price comes.',
    restPhone: 'Bhai calls this phone when the price comes.',
    restEmail: 'Bhai writes to {email} when the price comes.',
    restNone: 'Come back any time: the price waits for you here.',
    setPrice: 'Set my price',
    close: 'Close the slip',
    closeAsk: 'Close this slip? Bhai stops looking, and your USDT never moved.',
    closeYes: 'Close it',
    closeKeep: 'Keep it open',
    maker: 'A {other} took your price',
    makerHalf: 'A {other} meets you in the middle',
    makerNote: 'They said yes and are waiting for you.',
    night: 'It is night in India. Your hour starts at 8 am, or start now.',
    start: 'Start the deal',
    askNext: 'Bhai asks the {other}. The deal opens when they say yes: they have an hour.',
    notThis: 'Not this one',
    taker: 'Waiting for the {other}',
    takerNote: 'The deal starts the moment they say yes.',
    takerNight: 'It is night in India. Their hour starts at 8 am, and your price is held until {time}.',
    missed: 'You missed a {other}',
    missedNote: 'They waited an hour. Tell Bhai you are here, and he goes on looking.',
    still: 'I’m still looking',
    ready: 'A {other} is ready',
    readyKey: { sell: 'Sell at ₹{rate}', buy: 'Buy at ₹{rate}' },
    middle: 'Meet the {other} in the middle',
    middleKey: 'Meet at ₹{rate}',
    middleOr: { sell: 'Or sell at their price, ₹{rate}', buy: 'Or buy at their price, ₹{rate}' },
    near: 'A {other} is ₹{gap} away',
    nearKey: 'Meet at ₹{rate}',
    yours: 'Your price',
    marketIs: 'Today’s market',
    theirs: 'Their price',
    give: { sell: '₹{rate} each, for your {usdt} USDT', buy: '{usdt} USDT comes to you, ₹{rate} each' },
    half: 'Half of TRON’s fee is counted in: {fee} USDT',
    seat: 'Buyers and sellers meet at {time}',
    seatNow: 'Buyers and sellers are meeting now',
    seatIn: '{count} on the other side, with {usdt} USDT',
    seatEmpty: 'You are the first on your side',
    seatBound: { sell: 'never below ₹{rate}', buy: 'never above ₹{rate}' },
    seatKey: 'Keep me a place',
    seatNote: 'You can give it up any time before it starts.',
    seated: 'You are in for {time}',
    seatedNow: 'It is on, and you are in',
    seatedNote: {
      sell: 'Bhai matches you with the best buyer and the deal starts by itself. He calls you, and you send your USDT.',
      buy: 'Bhai matches you with the best seller and the deal starts by itself. You pay only once their USDT is locked.',
    },
    leave: 'Give up my place',
    call: 'Where does Bhai call you?',
    callNote: 'A {other} waits one hour for your yes. Email is too slow for that.',
    callPhone: 'Call this phone',
    callTelegram: 'Call me on Telegram',
    callOpen: 'Open Telegram',
    callStart: 'Press Start in the chat. This slip moves on by itself.',
    callBlocked: 'Your browser blocks notifications here, so let it be Telegram.',
    part: 'A trader takes {usdt} USDT right now',
    partKey: { sell: 'Sell {usdt} USDT now', buy: 'Buy {usdt} USDT now' },
    partNote: 'This slip closes and a new one opens for that amount.',
  },
  bhai: {
    hello: { led: 'HI, I AM BHAI', line: 'Tell me an amount and I get you one price. The USDT stays locked until the rupees land.' },
    idle: { led: 'HOW MUCH?', line: 'Type it on the slip. Nothing moves until you agree.' },
    memory: { led: 'LAST TIME ₹{rate}', line: '{deal} on {date}. Today the market is about ₹{today}.' },
    quote: { led: 'PRICE IS HERE', line: 'It is yours until {time}. Nothing moves until you press the key.' },
    quoteView: { led: 'PRICE IS HERE', line: 'It is held until {time}. Someone with the right to accept has to take it.' },
    asking: { led: 'ASKING TRADERS', line: 'It comes to the slip by itself. Nobody sees your name or bank yet.' },
    expired: { led: 'TIME RAN OUT', line: 'The market moves, so I hold a price only for a while. Ask again and I get you today’s.' },
    waiting: { led: 'LOOKING', line: 'You can close the app. I hold the price for ten minutes and call you.' },
    offer: { led: '{other} IS CLOSE', line: 'Look at both prices on the slip. The one in the middle is fair to both.' },
    maker: { led: 'YOUR MOVE', line: 'They said yes and wait one hour. Start, and I open the deal.' },
    taker: { led: 'WAITING', line: 'I asked them. The deal opens by itself the moment they say yes.' },
    missed: { led: 'ARE YOU HERE?', line: 'I stopped showing your price, so nobody waits for nothing.' },
    seat: { led: 'MEET AT {clock}', line: 'Everybody trades at one time, so there are more people to choose from.' },
    seated: { led: 'YOU ARE IN', line: 'Keep your phone near you at {time}. I do the matching.' },
  },
};

const hi: ExchangeWords = {
  page: 'बेचें और ख़रीदें',
  tabs: { sell: 'बेचें', buy: 'ख़रीदें' },
  other: { sell: 'ख़रीदार', buy: 'विक्रेता' },
  form: {
    amount: { sell: 'आप बेच रहे हैं, USDT', buy: 'आप ख़रीद रहे हैं, USDT' },
    get: { sell: 'आपको मिलेंगे क़रीब', buy: 'आप देंगे क़रीब' },
    exact: { sell: 'आपको मिलेंगे', buy: 'आप देंगे' },
    about: 'क़रीब',
    rupees: { sell: 'आपको मिलेंगे, रुपये', buy: 'आप देंगे, रुपये' },
    how: 'कितने?',
    quick: 'झटपट रकम, USDT में',
    when: 'कब',
    now: 'अभी',
    own: 'मेरा भाव',
    each: 'क़रीब ₹{rate} का भाव',
    market: 'आज का बाज़ार',
    noRate: 'भाव भाई बताएगा',
    session: { sell: '{time} बजे ख़रीदार और विक्रेता मिलते हैं। भाई आपको सबसे अच्छे ख़रीदार से मिलाता है, ₹{bound} से कम पर कभी नहीं।', buy: '{time} बजे ख़रीदार और विक्रेता मिलते हैं। भाई आपको सबसे अच्छे विक्रेता से मिलाता है, ₹{bound} से ज़्यादा पर कभी नहीं।' },
    sessionNow: { sell: 'ख़रीदार और विक्रेता अभी मिल रहे हैं। भाई आपको सबसे अच्छे ख़रीदार से मिलाता है, ₹{bound} से कम पर कभी नहीं।', buy: 'ख़रीदार और विक्रेता अभी मिल रहे हैं। भाई आपको सबसे अच्छे विक्रेता से मिलाता है, ₹{bound} से ज़्यादा पर कभी नहीं।' },
    ownLabel: { sell: 'इससे कम नहीं', buy: 'इससे ज़्यादा नहीं' },
    ownUnit: '1 USDT का',
    ownLine: 'भाई एक दिन तक ढूँढता है। आप कभी भी रोक सकते हैं।',
    to: { sell: 'रुपये यहाँ आएँगे', buy: 'USDT यहाँ आएँगे' },
    change: 'बदलें',
    manage: 'देखें',
    addBank: 'वह बैंक जोड़ें जहाँ रुपये आएँगे',
    addWallet: 'वह वॉलेट जोड़ें जहाँ USDT आएँगे',
    addPay: 'वह बैंक जोड़ें जिससे आप पैसे देंगे',
    addNote: 'एक मिनट का काम है। आपकी पर्ची यहीं रहेगी।',
    payNote: 'विक्रेता सिर्फ़ आपके नाम के खाते से रुपये लेता है।',
    admin: 'इसे {name} का एडमिन जोड़ता है।',
    payFrom: 'आप {account} से पैसे देंगे',
    payFromMore: 'आप {account} या अपने किसी और खाते से पैसे देंगे',
    missing: 'कितने? पर्ची पर लिखें।',
    missingOwn: '1 USDT का अपना भाव लिखें।',
    go: 'मेरा भाव बताओ',
    goSession: '{time} बजे के लिए जगह रखें',
    goOwn: '₹{rate} का भाव माँगें',
    goBank: 'मेरा बैंक जोड़ें',
    goWallet: 'मेरा वॉलेट जोड़ें',
    sending: 'भाई पूछ रहा है',
    clear: 'मिटाएँ',
    pad: 'नंबर',
    secure: 'पहले अपना खाता सुरक्षित करें',
    secureNote: 'पैसे कहाँ आएँगे, यह बदलने पर हर बार आपका Telegram या ऑथेंटिकेटर ऐप पुष्टि करता है।',
    secureNoteEmail: 'पैसे कहाँ आएँगे, यह बदलने पर हर बार आपका ईमेल या ऑथेंटिकेटर ऐप पुष्टि करता है।',
    secureKey: 'शुरू करें',
  },
  notice: {
    nobody: 'आपकी पिछली पर्ची किसी ने नहीं ली। आपके USDT कहीं नहीं गए।',
    again: 'फिर ढूँढो',
    declined: 'पर्ची {ref} को भाव नहीं मिला।',
    running: 'आपका सौदा {ref} चालू है।',
    open: 'खोलें',
  },
  quote: {
    title: 'भाई ने भाव पक्का रखा है',
    get: { sell: '{to} में, आपके {usdt} USDT के बदले', buy: 'आप इतने देंगे, और {usdt} USDT {to} में आएँगे' },
    rate: '1 USDT',
    until: 'इस समय तक पक्का',
    network: 'TRON की फ़ीस, इसी में शामिल',
    asked: 'आपने माँगा था',
    still: 'अभी कुछ नहीं गया',
    next: {
      sell: 'बटन दबाते ही भाई सिर्फ़ इसी सौदे का पता देता है। आप USDT वहाँ भेजते हैं और ख़रीदार आपके बैंक में रुपये भेजता है।',
      buy: 'बटन दबाते ही विक्रेता के USDT आपके लिए लॉक होते हैं। फिर आप अपने खाते से पैसे भेजते हैं।',
    },
    go: { sell: '{usdt} USDT बेचें', buy: '{usdt} USDT ख़रीदें' },
    no: 'यह भाव नहीं',
    noAsk: 'यह भाव जाने दें? पर्ची नए भाव के लिए खुली रहेगी।',
    noYes: 'जाने दें',
    noKeep: 'रखें',
    cannot: 'यह भाव वही ले सकता है जिसे मंज़ूरी का अधिकार है।',
  },
  asking: {
    title: 'भाई भाव पूछ रहा है',
    gathering: 'भाई भाव मिला रहा है',
    gatheringNote: 'बड़ी रकम में थोड़ा ज़्यादा समय लगता है।',
    best: 'सबसे अच्छा भाव यहीं आएगा',
    bestNote: 'अपने आप, पेज दोबारा खोलने की ज़रूरत नहीं',
    here: 'आपका भाव यहीं आएगा',
    hereNote: 'अपने आप, पेज दोबारा खोलने की ज़रूरत नहीं',
    expired: 'वह भाव निकल गया',
    expiredLine: '₹{rate} का भाव {time} तक था',
    expiredNote: 'भाई ने ट्रेडरों को बता दिया है। नया भाव यहीं अपने आप आएगा।',
    reprice: 'नया भाव लें',
  },
  wait: {
    to: '{to} में',
    about: '{to} में, आज के बाज़ार से क़रीब {about}',
    slip: 'पर्ची ट्रेडरों के पास है',
    slipNote: 'आपका नाम या बैंक अभी किसी को नहीं दिखता',
    first: 'पहले भाव का इंतज़ार है',
    firstNote: 'पसंद आए तो लें, नहीं तो नहीं',
    line: '{online} ट्रेडर ऑनलाइन हैं, आपका नंबर {place} है',
    now: 'अभी',
    closes: '{time} बजे पर्ची बंद हो जाएगी',
    closesNote: 'आपके USDT कहीं नहीं गए',
    today: 'आज',
    tomorrow: 'कल',
    keep: 'पर्ची खुली रखें',
    for: ['1 घंटा', '1 दिन', '3 दिन', '1 हफ़्ता'],
    paused: 'भाव थोड़ी देर रुके हुए हैं',
    pausedNote: 'बाज़ार लौटते ही आपकी पर्ची को भाव मिलेगा।',
    rest: 'यहाँ रुकने की ज़रूरत नहीं',
    restTelegram: 'भाव आते ही भाई आपको Telegram पर लिखेगा।',
    restPhone: 'भाव आते ही भाई इसी फ़ोन पर बुलाएगा।',
    restEmail: 'भाव आते ही भाई {email} पर लिखेगा।',
    restNone: 'कभी भी लौट आएँ: भाव यहीं मिलेगा।',
    setPrice: 'मेरा भाव रखें',
    close: 'पर्ची बंद करें',
    closeAsk: 'पर्ची बंद करें? भाई ढूँढना रोक देगा, और आपके USDT कहीं नहीं गए।',
    closeYes: 'बंद करें',
    closeKeep: 'खुली रखें',
    maker: '{other} ने आपका भाव लिया',
    makerHalf: '{other} बीच के भाव पर मिल रहा है',
    makerNote: 'उन्होंने हाँ कह दी है और आपका इंतज़ार कर रहे हैं।',
    night: 'भारत में रात है। आपका घंटा सुबह 8 बजे से गिना जाएगा, चाहें तो अभी शुरू करें।',
    start: 'सौदा शुरू करें',
    askNext: 'भाई {other} से पूछेगा। उनके हाँ कहते ही सौदा खुल जाएगा: उनके पास एक घंटा है।',
    notThis: 'यह वाला नहीं',
    taker: '{other} का इंतज़ार है',
    takerNote: 'उनके हाँ कहते ही सौदा शुरू हो जाएगा।',
    takerNight: 'भारत में रात है। उनका घंटा सुबह 8 बजे से गिना जाएगा, और आपका भाव {time} तक पक्का है।',
    missed: 'एक {other} निकल गया',
    missedNote: 'वे एक घंटा रुके थे। भाई को बताएँ कि आप यहीं हैं, वह फिर ढूँढेगा।',
    still: 'मैं यहीं हूँ, ढूँढो',
    ready: '{other} तैयार है',
    readyKey: { sell: '₹{rate} पर बेचें', buy: '₹{rate} पर ख़रीदें' },
    middle: '{other} से बीच के भाव पर मिलें',
    middleKey: '₹{rate} पर मिलें',
    middleOr: { sell: 'या उनके भाव ₹{rate} पर बेचें', buy: 'या उनके भाव ₹{rate} पर ख़रीदें' },
    near: '{other} बस ₹{gap} दूर है',
    nearKey: '₹{rate} पर मिलें',
    yours: 'आपका भाव',
    marketIs: 'आज का बाज़ार',
    theirs: 'उनका भाव',
    give: { sell: '₹{rate} का भाव, आपके {usdt} USDT के बदले', buy: '{usdt} USDT आपको मिलेंगे, ₹{rate} का भाव' },
    half: 'TRON की आधी फ़ीस इसी में शामिल: {fee} USDT',
    seat: '{time} बजे ख़रीदार और विक्रेता मिलते हैं',
    seatNow: 'ख़रीदार और विक्रेता अभी मिल रहे हैं',
    seatIn: 'सामने वाले: {count}, {usdt} USDT के साथ',
    seatEmpty: 'अपनी तरफ़ आप पहले हैं',
    seatBound: { sell: '₹{rate} से कम पर कभी नहीं', buy: '₹{rate} से ज़्यादा पर कभी नहीं' },
    seatKey: 'मेरी जगह रखें',
    seatNote: 'शुरू होने से पहले कभी भी छोड़ सकते हैं।',
    seated: '{time} बजे के लिए आपकी जगह पक्की',
    seatedNow: 'शुरू हो गया, आपकी जगह पक्की है',
    seatedNote: {
      sell: 'भाई आपको सबसे अच्छे ख़रीदार से मिलाता है और सौदा अपने आप शुरू होता है। वह आपको बुलाएगा, फिर आप USDT भेजेंगे।',
      buy: 'भाई आपको सबसे अच्छे विक्रेता से मिलाता है और सौदा अपने आप शुरू होता है। उनके USDT लॉक होने के बाद ही आप पैसे देंगे।',
    },
    leave: 'मेरी जगह छोड़ें',
    call: 'भाई आपको कहाँ बुलाए?',
    callNote: '{other} आपकी हाँ के लिए एक घंटा रुकता है। ईमेल इसके लिए धीमा है।',
    callPhone: 'इसी फ़ोन पर बुलाओ',
    callTelegram: 'Telegram पर बुलाओ',
    callOpen: 'Telegram खोलें',
    callStart: 'चैट में Start दबाएँ। पर्ची अपने आप आगे बढ़ेगी।',
    callBlocked: 'आपका ब्राउज़र यहाँ सूचनाएँ रोकता है, इसलिए Telegram ठीक रहेगा।',
    part: 'एक ट्रेडर अभी {usdt} USDT लेगा',
    partKey: { sell: '{usdt} USDT अभी बेचें', buy: '{usdt} USDT अभी ख़रीदें' },
    partNote: 'यह पर्ची बंद होगी और उस रकम की नई खुलेगी।',
  },
  bhai: {
    hello: { led: 'नमस्ते, मैं भाई हूँ', line: 'रकम बताइए, मैं एक पक्का भाव लाता हूँ। रुपये आने तक USDT लॉक रहते हैं।' },
    idle: { led: 'कितने?', line: 'पर्ची पर लिखिए। आपकी हाँ के बिना कुछ नहीं जाता।' },
    memory: { led: 'पिछली बार ₹{rate}', line: '{date} को {deal}। आज बाज़ार क़रीब ₹{today} है।' },
    quote: { led: 'भाव आ गया', line: '{time} तक आपका है। बटन दबाने तक कुछ नहीं जाता।' },
    quoteView: { led: 'भाव आ गया', line: '{time} तक पक्का है। इसे वही ले सकता है जिसे मंज़ूरी का अधिकार है।' },
    asking: { led: 'पूछ रहा हूँ', line: 'भाव पर्ची पर अपने आप आएगा। आपका नाम या बैंक अभी किसी को नहीं दिखता।' },
    expired: { led: 'समय निकल गया', line: 'बाज़ार चलता रहता है, इसलिए भाव थोड़ी देर ही पक्का रहता है। फिर पूछिए, आज का भाव लाता हूँ।' },
    waiting: { led: 'ढूँढ रहा हूँ', line: 'ऐप बंद कर सकते हैं। भाव मिलते ही दस मिनट पक्का रखूँगा और आपको बुलाऊँगा।' },
    offer: { led: '{other} पास है', line: 'पर्ची पर दोनों भाव देखिए। बीच वाला दोनों के लिए ठीक है।' },
    maker: { led: 'आपकी बारी', line: 'उन्होंने हाँ कही है और एक घंटा रुकेंगे। शुरू कीजिए, मैं सौदा खोलता हूँ।' },
    taker: { led: 'इंतज़ार', line: 'मैंने पूछ लिया है। उनके हाँ कहते ही सौदा अपने आप खुलेगा।' },
    missed: { led: 'आप यहीं हैं?', line: 'मैंने आपका भाव दिखाना रोक दिया, ताकि कोई बेकार न रुके।' },
    seat: { led: '{clock} बजे मिलते हैं', line: 'सब एक ही समय पर आते हैं, इसलिए चुनने को ज़्यादा लोग होते हैं।' },
    seated: { led: 'जगह पक्की', line: '{time} बजे फ़ोन पास रखिए। मिलाना मेरा काम है।' },
  },
};

const hg: ExchangeWords = {
  page: 'Bechein aur kharidein',
  tabs: { sell: 'Bechein', buy: 'Kharidein' },
  other: { sell: 'buyer', buy: 'seller' },
  form: {
    amount: { sell: 'Aap bech rahe hain, USDT', buy: 'Aap kharid rahe hain, USDT' },
    get: { sell: 'Aapko milenge lagbhag', buy: 'Aap denge lagbhag' },
    exact: { sell: 'Aapko milenge', buy: 'Aap denge' },
    about: 'lagbhag',
    rupees: { sell: 'Aapko milenge, rupaye', buy: 'Aap denge, rupaye' },
    how: 'Kitne?',
    quick: 'Jhatpat amount, USDT mein',
    when: 'Kab',
    now: 'ABHI',
    own: 'MERA RATE',
    each: 'Lagbhag ₹{rate} ka rate',
    market: 'aaj ka market',
    noRate: 'Price Bhai batayega',
    session: { sell: '{time} par buyers aur sellers milte hain. Bhai aapko sabse achhe buyer se milata hai, ₹{bound} se kam par kabhi nahi.', buy: '{time} par buyers aur sellers milte hain. Bhai aapko sabse achhe seller se milata hai, ₹{bound} se zyada par kabhi nahi.' },
    sessionNow: { sell: 'Buyers aur sellers abhi mil rahe hain. Bhai aapko sabse achhe buyer se milata hai, ₹{bound} se kam par kabhi nahi.', buy: 'Buyers aur sellers abhi mil rahe hain. Bhai aapko sabse achhe seller se milata hai, ₹{bound} se zyada par kabhi nahi.' },
    ownLabel: { sell: 'Isse kam nahi', buy: 'Isse zyada nahi' },
    ownUnit: '1 USDT ka',
    ownLine: 'Bhai ek din tak dhoondhta hai. Aap kabhi bhi rok sakte hain.',
    to: { sell: 'Rupaye yahan aayenge', buy: 'USDT yahan aayenge' },
    change: 'Badlein',
    manage: 'Dekhein',
    addBank: 'Woh bank jodein jahan rupaye aayenge',
    addWallet: 'Woh wallet jodein jahan USDT aayenge',
    addPay: 'Woh bank jodein jisse aap paise denge',
    addNote: 'Ek minute ka kaam hai. Aapki parchi yahin rahegi.',
    payNote: 'Seller sirf aapke naam ke account se rupaye leta hai.',
    admin: 'Ise {name} ka admin jodta hai.',
    payFrom: 'Aap {account} se paise denge',
    payFromMore: 'Aap {account} ya apne kisi aur account se paise denge',
    missing: 'Kitne? Parchi par likhein.',
    missingOwn: '1 USDT ka apna rate likhein.',
    go: 'Mera price batao',
    goSession: '{time} ke liye jagah rakhein',
    goOwn: '₹{rate} ka rate maangein',
    goBank: 'Mera bank jodein',
    goWallet: 'Mera wallet jodein',
    sending: 'Bhai pooch raha hai',
    clear: 'Mitaayein',
    pad: 'Number',
    secure: 'Pehle apna account surakshit karein',
    secureNote: 'Paise kahan aayenge, yeh badalne par har baar aapka Telegram ya authenticator app confirm karta hai.',
    secureNoteEmail: 'Paise kahan aayenge, yeh badalne par har baar aapka email ya authenticator app confirm karta hai.',
    secureKey: 'Shuru karein',
  },
  notice: {
    nobody: 'Aapki pichhli parchi kisi ne nahi li. Aapke USDT kahin nahi gaye.',
    again: 'Phir dhoondho',
    declined: 'Parchi {ref} ko price nahi mila.',
    running: 'Aapki deal {ref} chalu hai.',
    open: 'Kholein',
  },
  quote: {
    title: 'Bhai ne price pakka rakha hai',
    get: { sell: '{to} mein, aapke {usdt} USDT ke badle', buy: 'aap itne denge, aur {usdt} USDT {to} mein aayenge' },
    rate: '1 USDT',
    until: 'Is time tak pakka',
    network: 'TRON ki fee, isi mein included',
    asked: 'Aapne maanga tha',
    still: 'Abhi kuch nahi gaya',
    next: {
      sell: 'Button dabaate hi Bhai sirf isi deal ka address deta hai. Aap USDT wahan bhejte hain, aur buyer aapke bank mein rupaye bhejta hai.',
      buy: 'Button dabaate hi seller ke USDT aapke liye lock hote hain. Phir aap apne account se paise bhejte hain.',
    },
    go: { sell: '{usdt} USDT bechein', buy: '{usdt} USDT kharidein' },
    no: 'Yeh price nahi',
    noAsk: 'Yeh price jaane dein? Parchi naye price ke liye khuli rahegi.',
    noYes: 'Jaane dein',
    noKeep: 'Rakhein',
    cannot: 'Yeh price wahi le sakta hai jise accept karne ka haq hai.',
  },
  asking: {
    title: 'Bhai price pooch raha hai',
    gathering: 'Bhai prices mila raha hai',
    gatheringNote: 'Badi amount mein thoda zyada time lagta hai.',
    best: 'Sabse achha price yahin aayega',
    bestNote: 'apne aap, reload ki zaroorat nahi',
    here: 'Aapka price yahin aayega',
    hereNote: 'apne aap, reload ki zaroorat nahi',
    expired: 'Woh price nikal gaya',
    expiredLine: '₹{rate} ka price {time} tak tha',
    expiredNote: 'Bhai ne traders ko bata diya hai. Naya price yahin apne aap aayega.',
    reprice: 'Naya price lein',
  },
  wait: {
    to: '{to} mein',
    about: '{to} mein, aaj ke market se lagbhag {about}',
    slip: 'Parchi traders ke paas hai',
    slipNote: 'aapka naam ya bank abhi kisi ko nahi dikhta',
    first: 'Pehle price ka intezaar hai',
    firstNote: 'pasand aaye toh lein, nahi toh nahi',
    line: '{online} traders online hain, aapka number {place} hai',
    now: 'abhi',
    closes: '{time} par parchi band ho jaayegi',
    closesNote: 'aapke USDT kahin nahi gaye',
    today: 'aaj',
    tomorrow: 'kal',
    keep: 'Parchi khuli rakhein',
    for: ['1 ghanta', '1 din', '3 din', '1 hafta'],
    paused: 'Prices thodi der ruke hue hain',
    pausedNote: 'Market lautte hi aapki parchi ko price milega.',
    rest: 'Yahan rukne ki zaroorat nahi',
    restTelegram: 'Price aate hi Bhai aapko Telegram par likhega.',
    restPhone: 'Price aate hi Bhai isi phone par bulayega.',
    restEmail: 'Price aate hi Bhai {email} par likhega.',
    restNone: 'Kabhi bhi laut aayein: price yahin milega.',
    setPrice: 'Mera rate rakhein',
    close: 'Parchi band karein',
    closeAsk: 'Parchi band karein? Bhai dhoondhna rok dega, aur aapke USDT kahin nahi gaye.',
    closeYes: 'Band karein',
    closeKeep: 'Khuli rakhein',
    maker: 'Ek {other} ne aapka price liya',
    makerHalf: 'Ek {other} beech ke price par mil raha hai',
    makerNote: 'Unhone haan keh di hai aur aapka intezaar kar rahe hain.',
    night: 'India mein raat hai. Aapka ghanta subah 8 baje se gina jaayega, chahein toh abhi shuru karein.',
    start: 'Deal shuru karein',
    askNext: 'Bhai {other} se poochega. Unke haan kehte hi deal khul jayegi: unke paas ek ghanta hai.',
    notThis: 'Yeh wala nahi',
    taker: '{other} ka intezaar hai',
    takerNote: 'Unke haan kehte hi deal shuru ho jaayegi.',
    takerNight: 'India mein raat hai. Unka ghanta subah 8 baje se gina jaayega, aur aapka price {time} tak pakka hai.',
    missed: 'Ek {other} nikal gaya',
    missedNote: 'Woh ek ghanta ruke the. Bhai ko batayein ki aap yahin hain, woh phir dhoondhega.',
    still: 'Main yahin hoon, dhoondho',
    ready: 'Ek {other} taiyaar hai',
    readyKey: { sell: '₹{rate} par bechein', buy: '₹{rate} par kharidein' },
    middle: '{other} se beech ke price par milein',
    middleKey: '₹{rate} par milein',
    middleOr: { sell: 'Ya unke price ₹{rate} par bechein', buy: 'Ya unke price ₹{rate} par kharidein' },
    near: '{other} bas ₹{gap} door hai',
    nearKey: '₹{rate} par milein',
    yours: 'Aapka price',
    marketIs: 'Aaj ka market',
    theirs: 'Unka price',
    give: { sell: '₹{rate} ka rate, aapke {usdt} USDT ke badle', buy: '{usdt} USDT aapko milenge, ₹{rate} ka rate' },
    half: 'TRON ki aadhi fee isi mein included: {fee} USDT',
    seat: '{time} par buyers aur sellers milte hain',
    seatNow: 'Buyers aur sellers abhi mil rahe hain',
    seatIn: 'Saamne wale: {count}, {usdt} USDT ke saath',
    seatEmpty: 'Apni taraf aap pehle hain',
    seatBound: { sell: '₹{rate} se kam par kabhi nahi', buy: '₹{rate} se zyada par kabhi nahi' },
    seatKey: 'Meri jagah rakhein',
    seatNote: 'Shuru hone se pehle kabhi bhi chhod sakte hain.',
    seated: '{time} ke liye aapki jagah pakki',
    seatedNow: 'Shuru ho gaya, aapki jagah pakki hai',
    seatedNote: {
      sell: 'Bhai aapko sabse achhe buyer se milata hai aur deal apne aap shuru hoti hai. Woh aapko bulayega, phir aap USDT bhejenge.',
      buy: 'Bhai aapko sabse achhe seller se milata hai aur deal apne aap shuru hoti hai. Unke USDT lock hone ke baad hi aap paise denge.',
    },
    leave: 'Meri jagah chhodein',
    call: 'Bhai aapko kahan bulaye?',
    callNote: '{other} aapki haan ke liye ek ghanta rukta hai. Email iske liye slow hai.',
    callPhone: 'Isi phone par bulao',
    callTelegram: 'Telegram par bulao',
    callOpen: 'Telegram kholein',
    callStart: 'Chat mein Start dabaayein. Parchi apne aap aage badhegi.',
    callBlocked: 'Aapka browser yahan notifications rokta hai, isliye Telegram theek rahega.',
    part: 'Ek trader abhi {usdt} USDT lega',
    partKey: { sell: '{usdt} USDT abhi bechein', buy: '{usdt} USDT abhi kharidein' },
    partNote: 'Yeh parchi band hogi aur us amount ki nayi khulegi.',
  },
  bhai: {
    hello: { led: 'MAIN HOON BHAI', line: 'Amount bataiye, main ek pakka price laata hoon. Rupaye aane tak USDT lock rehte hain.' },
    idle: { led: 'KITNE?', line: 'Parchi par likhiye. Aapki haan ke bina kuch nahi jaata.' },
    memory: { led: 'PICHHLI BAAR ₹{rate}', line: '{date} ko {deal}. Aaj market lagbhag ₹{today} hai.' },
    quote: { led: 'PRICE AA GAYA', line: '{time} tak aapka hai. Button dabaane tak kuch nahi jaata.' },
    quoteView: { led: 'PRICE AA GAYA', line: '{time} tak pakka hai. Ise wahi le sakta hai jise accept karne ka haq hai.' },
    asking: { led: 'POOCH RAHA HOON', line: 'Price parchi par apne aap aayega. Aapka naam ya bank abhi kisi ko nahi dikhta.' },
    expired: { led: 'TIME NIKAL GAYA', line: 'Market chalta rehta hai, isliye price thodi der hi pakka rehta hai. Phir poochiye, aaj ka price laata hoon.' },
    waiting: { led: 'DHOONDH RAHA HOON', line: 'App band kar sakte hain. Price milte hi das minute pakka rakhunga aur aapko bulaunga.' },
    offer: { led: '{other} PAAS HAI', line: 'Parchi par dono price dekhiye. Beech wala dono ke liye theek hai.' },
    maker: { led: 'AAPKI BAARI', line: 'Unhone haan kahi hai aur ek ghanta rukenge. Shuru kijiye, main deal kholta hoon.' },
    taker: { led: 'INTEZAAR', line: 'Maine pooch liya hai. Unke haan kehte hi deal apne aap khulegi.' },
    missed: { led: 'AAP YAHIN HAIN?', line: 'Maine aapka price dikhana rok diya, taaki koi bekaar na ruke.' },
    seat: { led: 'MILTE HAIN {clock}', line: 'Sab ek hi time par aate hain, isliye chunne ko zyada log hote hain.' },
    seated: { led: 'JAGAH PAKKI', line: '{time} par phone paas rakhiye. Milana mera kaam hai.' },
  },
};

export const EXCHANGE_WORDS: Record<Lang, ExchangeWords> = { en, hi, hg };
