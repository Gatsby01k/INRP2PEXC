import type { Lang } from '../../i18n/lang.ts';
import type { Sides } from './exchange.ts';

/** A title and the line under it. */
type Pair = readonly [string, string];

/**
 * What a window says to whoever came to it by a link and may have no account at all: a price sent to one client (D-01), a
 * trader's deal (ADR 0020), a bhai's invitation (ADR 0039), and the foot of the robot's email (ADR 0034).
 */
export interface LinkWords {
  readonly how: { readonly title: string; readonly other: Sides; readonly sell: readonly Pair[]; readonly buy: readonly Pair[] };
  readonly quote: {
    readonly link: string;
    readonly only: Pair;
    readonly nobody: string;
    readonly later: string;
    readonly aside: { readonly title: string; readonly body: string; readonly back: string; readonly no: string };
    readonly who: {
      readonly title: string;
      readonly body: string;
      readonly pick: string;
      readonly send: string;
      readonly sent: string;
      readonly code: string;
      readonly again: string;
      readonly yes: Sides;
      readonly no: string;
      /** The one sentence the server gives for every code that did not work. */
      readonly wrong: string;
      readonly left: string;
      readonly leftOne: string;
      readonly back: string;
    };
    readonly unsent: string;
    readonly unsaid: string;
    readonly done: { readonly title: string; readonly body: Sides; readonly key: string };
    readonly refused: Pair;
    readonly over: Pair;
    readonly taken: Pair;
    readonly closed: Pair;
    readonly again: string;
    readonly mine: string;
    readonly says: { readonly open: Pair; readonly over: Pair; readonly done: Pair; readonly refused: Pair; readonly closed: Pair };
  };
  readonly deal: {
    readonly heading: Sides;
    readonly title: string;
    readonly sub: Sides;
    readonly rate: string;
    readonly until: string;
    readonly signIn: string;
    readonly take: string;
    readonly first: string;
    readonly yours: string;
    readonly safe: Pair;
    /** Painted on the shutter of a link nobody can use any more. */
    readonly shut: Readonly<Record<DealOver, string>>;
    readonly over: Readonly<Record<DealOver, Pair>>;
    readonly prices: string;
    readonly desk: { readonly no: string; readonly line: string; readonly done: string; readonly time: string; readonly minutes: string; readonly prices: string };
    readonly mine: string;
  };
  readonly invite: { readonly title: string; readonly nobody: string; readonly lede: string; readonly rate: string; readonly lines: readonly string[]; readonly key: string; readonly note: string; readonly says: Pair };
  readonly quiet: { readonly title: string; readonly body: string; readonly key: string; readonly done: Pair; readonly gone: Pair; readonly open: string; readonly stays: { readonly title: string; readonly lines: readonly string[] }; readonly says: Pair };
}

/** Why a trader's link can no longer be taken. */
export type DealOver = 'TAKEN' | 'DONE' | 'EXPIRED' | 'REVOKED' | 'CLOSED';

const en: LinkWords = {
  how: {
    title: 'How it goes',
    other: { sell: 'the buyer', buy: 'the seller' },
    sell: [
      ['You say yes', 'at exactly this price'],
      ['You send the USDT', 'to an address made for this deal alone'],
      ['Rupees come to your bank', 'from {who}, account to account'],
      ['You look, then let go', 'only then does the USDT leave'],
    ],
    buy: [
      ['You say yes', 'at exactly this price'],
      ['The USDT is locked for you', 'in an address made for this deal alone'],
      ['You pay the rupees', 'to {who}, from your own account'],
      ['The USDT comes to your wallet', 'the moment the rupees are confirmed'],
    ],
  },
  quote: {
    link: 'Private link',
    only: ['This link is for you alone', 'Opening it says yes to nothing. To say yes, you enter a code that comes to your own email.'],
    nobody: 'Nobody on this account may say yes yet. Ask INRP2P to arrange it, and this link will work.',
    later: 'Not now',
    aside: { title: 'Put aside', body: 'Nothing was sent to anyone. The price stays yours until {time}: come back to this link and take it while it lasts.', back: 'Back to the price', no: 'Turn it down for good' },
    who: {
      title: 'Is it you?',
      body: 'Bhai sends 6 digits to the email of someone who may say yes.',
      pick: 'Send the code to',
      send: 'Send the code',
      sent: '6 digits, sent to',
      code: 'Code',
      again: 'Send it again',
      yes: { sell: 'Yes, sell {usdt} USDT', buy: 'Yes, buy {usdt} USDT' },
      no: 'Turn this price down',
      wrong: 'The code is invalid or has expired.',
      left: '{n} tries left.',
      leftOne: 'One try left.',
      back: 'Back to the price',
    },
    unsent: 'The code could not be sent. Reload the page and try again.',
    unsaid: 'That did not reach INRP2P, so nothing changed. Reload the page and try again.',
    done: {
      title: 'It’s a deal',
      body: { sell: 'Deal {ref} is open. Sign in with your email to see where the USDT goes.', buy: 'Deal {ref} is open. Sign in with your email to see where to pay.' },
      key: 'Open the deal',
    },
    refused: ['You turned it down', 'INRP2P knows. Ask for a new price whenever you like.'],
    over: ['This price ran out', 'It was held until {time}. The market moves, so Bhai keeps a price only for a while.'],
    taken: ['It is a deal already', 'Someone on your account said yes. Sign in to follow it.'],
    closed: ['This price is closed', 'It was turned down, or a newer one took its place.'],
    again: 'Get a new price',
    mine: 'See my deals',
    says: {
      open: ['ONLY FOR YOU', 'I hold this price until {time}. Nothing moves until you say yes and give me the code.'],
      over: ['TIME RAN OUT', 'Come to the window and ask again. I get you today’s price.'],
      done: ['DONE', 'I tell you the moment the money moves. You can put the phone away.'],
      refused: ['AS YOU SAY', 'That price is gone. Ask me any time, and I get you a new one.'],
      closed: ['ASK AGAIN', 'That price is gone. Come to the window, and I get you today’s.'],
    },
  },
  deal: {
    heading: { sell: 'Sell {usdt} USDT for ₹{inr}', buy: 'Buy {usdt} USDT for ₹{inr}' },
    title: 'A deal for you',
    sub: { sell: 'to your own bank, for your {usdt} USDT', buy: 'you pay this, and {usdt} USDT comes to your wallet' },
    rate: '1 USDT',
    until: 'Good until',
    signIn: 'Sign in and take this deal',
    take: 'Take this deal',
    first: 'The first to take it gets it, at exactly this price.',
    yours: 'It becomes yours alone, at exactly this price. You then have three minutes to say yes.',
    safe: ['Bhai holds the USDT', 'Not {name}, not you. It waits in an address made for this deal until the rupees are confirmed.'],
    shut: { TAKEN: 'TAKEN', DONE: 'DONE', EXPIRED: 'TIME UP', REVOKED: 'TAKEN BACK', CLOSED: 'CLOSED' },
    over: {
      TAKEN: ['This deal has been taken', 'Someone signed in and took it. If it was you, it is in your account.'],
      DONE: ['This deal is done', 'Whoever took it follows it in their account.'],
      EXPIRED: ['This link has run out', 'Ask {name} for a new one, or look at today’s prices.'],
      REVOKED: ['{name} took this link back', 'Ask for a new one, or look at today’s prices.'],
      CLOSED: ['{name} is closed just now', 'The link works again when the shutter is up.'],
    },
    prices: 'See {name}’s prices',
    desk: { no: 'Desk №{no}', line: 'An independent trader on INRP2P. The prices are their own.', done: 'Deals done', time: 'Usually takes', minutes: '{n} min', prices: 'Today’s prices' },
    mine: 'Your desks',
  },
  invite: {
    title: '{name} invited you',
    nobody: 'You’re invited',
    lede: 'Sell USDT for rupees, or buy it, at the market’s rate.',
    rate: 'Selling 1 USDT now brings',
    lines: ['One price for the whole amount, held for you', 'Bhai holds the USDT until the rupees are in the bank', 'Rupees straight to your own bank, by UPI or IMPS'],
    key: 'Open your account',
    note: 'A minute with your email or Telegram.',
    says: ['COME IN', 'Looking costs nothing. Ask me for a price, see it, and then decide.'],
  },
  quiet: {
    title: 'Stop Bhai’s messages?',
    body: 'He will not email or message you with suggestions any more. You can turn him back on in the app whenever you like.',
    key: 'Stop the messages',
    done: ['Quiet now', 'Bhai won’t write to you outside the app.'],
    gone: ['This link does not work any more', 'Choose what Bhai sends you in the app, on his own page.'],
    open: 'Open the app',
    stays: { title: 'These still come', lines: ['News of your deals', 'Codes to sign in', 'What Bhai says inside the app'] },
    says: ['NO PROBLEM', 'I stay at the window. Come whenever you need me.'],
  },
};

const hi: LinkWords = {
  how: {
    title: 'सौदा कैसे चलता है',
    other: { sell: 'ख़रीदार', buy: 'विक्रेता' },
    sell: [
      ['आप हाँ कहते हैं', 'ठीक इसी भाव पर'],
      ['आप USDT भेजते हैं', 'सिर्फ़ इसी सौदे के पते पर'],
      ['रुपये आपके बैंक में आते हैं', '{who} की ओर से, सीधे खाते से खाते'],
      ['आप देखते हैं, फिर छोड़ते हैं', 'USDT तभी जाते हैं'],
    ],
    buy: [
      ['आप हाँ कहते हैं', 'ठीक इसी भाव पर'],
      ['USDT आपके लिए लॉक होते हैं', 'सिर्फ़ इसी सौदे के पते में'],
      ['आप रुपये भेजते हैं', '{who} को, अपने ही खाते से'],
      ['USDT आपके वॉलेट में आते हैं', 'रुपये पक्के होते ही'],
    ],
  },
  quote: {
    link: 'निजी लिंक',
    only: ['यह लिंक सिर्फ़ आपके लिए है', 'इसे खोलना हाँ कहना नहीं है। हाँ कहने के लिए आप वह कोड डालते हैं जो आपके अपने ईमेल पर आता है।'],
    nobody: 'इस खाते में अभी कोई हाँ नहीं कह सकता। INRP2P से कहकर इसे चालू कराएँ, फिर यह लिंक चलेगा।',
    later: 'अभी नहीं',
    aside: { title: 'अलग रख दिया', body: 'किसी को कुछ नहीं भेजा गया। भाव {time} तक आपका है: तब तक इसी लिंक पर लौटकर इसे ले सकते हैं।', back: 'भाव पर लौटें', no: 'भाव को मना करें' },
    who: {
      title: 'क्या यह आप हैं?',
      body: 'भाई 6 अंकों का कोड उसके ईमेल पर भेजता है जिसे हाँ कहने का अधिकार है।',
      pick: 'कोड यहाँ भेजें',
      send: 'कोड भेजें',
      sent: '6 अंकों का कोड यहाँ भेजा है:',
      code: 'कोड',
      again: 'कोड दोबारा भेजें',
      yes: { sell: 'हाँ, {usdt} USDT बेचें', buy: 'हाँ, {usdt} USDT ख़रीदें' },
      no: 'भाव को मना करें',
      wrong: 'कोड ग़लत है, या उसका समय निकल गया।',
      left: '{n} कोशिशें बाकी।',
      leftOne: 'एक कोशिश बाकी।',
      back: 'भाव पर लौटें',
    },
    unsent: 'कोड नहीं जा पाया। पेज फिर से खोलकर कोशिश करें।',
    unsaid: 'यह INRP2P तक नहीं पहुँचा, इसलिए कुछ नहीं बदला। पेज फिर से खोलकर कोशिश करें।',
    done: {
      title: 'सौदा पक्का',
      body: { sell: 'सौदा {ref} खुल गया है। USDT कहाँ भेजने हैं, यह देखने के लिए अपने ईमेल से अंदर आएँ।', buy: 'सौदा {ref} खुल गया है। रुपये कहाँ भेजने हैं, यह देखने के लिए अपने ईमेल से अंदर आएँ।' },
      key: 'सौदा खोलें',
    },
    refused: ['आपने मना कर दिया', 'INRP2P को बता दिया है। जब चाहें, नया भाव पूछें।'],
    over: ['इस भाव का समय निकल गया', 'यह {time} तक पक्का था। बाज़ार चलता रहता है, इसलिए भाई भाव थोड़ी देर ही रखता है।'],
    taken: ['यह सौदा हो चुका है', 'आपके खाते से किसी ने हाँ कह दी। सौदा देखने के लिए अंदर आएँ।'],
    closed: ['यह भाव बंद है', 'इसे मना कर दिया गया, या इसकी जगह नया भाव आ गया।'],
    again: 'नया भाव पूछें',
    mine: 'मेरे सौदे देखें',
    says: {
      open: ['सिर्फ़ आपके लिए', 'यह भाव मैंने {time} तक पक्का रखा है। आपकी हाँ और कोड के बिना कुछ नहीं जाता।'],
      over: ['समय निकल गया', 'खिड़की पर आकर फिर पूछिए। आज का भाव लाता हूँ।'],
      done: ['हो गया', 'पैसे चलते ही मैं बता दूँगा। फ़ोन रख सकते हैं।'],
      refused: ['जैसा आप कहें', 'वह भाव अब नहीं रहा। जब चाहें पूछिए, नया भाव लाता हूँ।'],
      closed: ['फिर पूछिए', 'वह भाव अब नहीं रहा। खिड़की पर आइए, आज का भाव लाता हूँ।'],
    },
  },
  deal: {
    heading: { sell: '{usdt} USDT बेचें, ₹{inr} पाएँ', buy: '{usdt} USDT ख़रीदें, ₹{inr} में' },
    title: 'आपके लिए एक सौदा',
    sub: { sell: 'आपके अपने बैंक में, {usdt} USDT के बदले', buy: 'आप इतने देंगे, और {usdt} USDT आपके वॉलेट में आएँगे' },
    rate: '1 USDT',
    until: 'इस समय तक',
    signIn: 'अंदर आकर यह सौदा लें',
    take: 'यह सौदा लें',
    first: 'जो पहले लेगा, सौदा उसी का, ठीक इसी भाव पर।',
    yours: 'सौदा सिर्फ़ आपका हो जाता है, ठीक इसी भाव पर। फिर हाँ कहने के लिए तीन मिनट मिलते हैं।',
    safe: ['USDT भाई के पास रहते हैं', 'न {name} के पास, न आपके। रुपये पक्के होने तक वे सिर्फ़ इसी सौदे के पते में रहते हैं।'],
    shut: { TAKEN: 'ले लिया', DONE: 'हो गया', EXPIRED: 'समय ख़त्म', REVOKED: 'वापस लिया', CLOSED: 'बंद' },
    over: {
      TAKEN: ['यह सौदा किसी ने ले लिया', 'कोई अंदर आया और सौदा ले गया। अगर वह आप थे, तो सौदा आपके खाते में है।'],
      DONE: ['यह सौदा हो चुका है', 'जिसने लिया, वह इसे अपने खाते में देख रहा है।'],
      EXPIRED: ['इस लिंक का समय निकल गया', '{name} से नया लिंक माँगें, या आज के भाव देखें।'],
      REVOKED: ['{name} ने यह लिंक वापस ले लिया', 'नया लिंक माँगें, या आज के भाव देखें।'],
      CLOSED: ['{name} अभी बंद है', 'शटर उठते ही यह लिंक फिर चलेगा।'],
    },
    prices: '{name} के भाव देखें',
    desk: { no: 'डेस्क №{no}', line: 'INRP2P पर अपना काम करने वाला ट्रेडर। भाव उसके अपने हैं।', done: 'पूरे हुए सौदे', time: 'आम तौर पर लगते हैं', minutes: '{n} मिनट', prices: 'आज के भाव' },
    mine: 'आपके डेस्क',
  },
  invite: {
    title: '{name} ने आपको बुलाया है',
    nobody: 'आपको बुलाया गया है',
    lede: 'USDT बेचकर रुपये लें, या USDT ख़रीदें, बाज़ार के भाव पर।',
    rate: 'अभी 1 USDT बेचने पर मिलते हैं',
    lines: ['पूरी रक़म का एक ही भाव, आपके लिए पक्का', 'रुपये बैंक में आने तक USDT भाई के पास रहते हैं', 'रुपये सीधे आपके बैंक में, UPI या IMPS से'],
    key: 'अपना खाता खोलें',
    note: 'ईमेल या Telegram से एक मिनट में।',
    says: ['आइए', 'देखने का कोई पैसा नहीं। भाव पूछिए, देखिए, फिर तय कीजिए।'],
  },
  quiet: {
    title: 'भाई के संदेश बंद करें?',
    body: 'सुझाव के लिए भाई अब ईमेल या मैसेज नहीं करेगा। जब चाहें, ऐप में उसे फिर चालू कर सकते हैं।',
    key: 'संदेश बंद करें',
    done: ['अब भाई चुप है', 'ऐप के बाहर वह आपको नहीं लिखेगा।'],
    gone: ['यह लिंक अब नहीं चलता', 'भाई क्या भेजे, यह ऐप में उसके अपने पेज पर चुनें।'],
    open: 'ऐप खोलें',
    stays: { title: 'ये आते रहेंगे', lines: ['आपके सौदों की ख़बर', 'साइन-इन के कोड', 'ऐप के अंदर भाई की बातें'] },
    says: ['कोई बात नहीं', 'मैं खिड़की पर ही हूँ। जब ज़रूरत हो, आ जाइए।'],
  },
};

const hg: LinkWords = {
  how: {
    title: 'Deal kaise chalti hai',
    other: { sell: 'buyer', buy: 'seller' },
    sell: [
      ['Aap haan kehte hain', 'theek isi price par'],
      ['Aap USDT bhejte hain', 'sirf isi deal ke address par'],
      ['Rupaye aapke bank mein aate hain', '{who} ki taraf se, seedhe account se account'],
      ['Aap dekhte hain, phir chhodte hain', 'USDT tabhi jaate hain'],
    ],
    buy: [
      ['Aap haan kehte hain', 'theek isi price par'],
      ['USDT aapke liye lock hote hain', 'sirf isi deal ke address mein'],
      ['Aap rupaye bhejte hain', '{who} ko, apne hi account se'],
      ['USDT aapke wallet mein aate hain', 'rupaye pakke hote hi'],
    ],
  },
  quote: {
    link: 'Private link',
    only: ['Yeh link sirf aapke liye hai', 'Ise kholna haan kehna nahi hai. Haan kehne ke liye aap woh code daalte hain jo aapke apne email par aata hai.'],
    nobody: 'Is account mein abhi koi haan nahi keh sakta. INRP2P se kehkar ise chaalu karayein, phir yeh link chalega.',
    later: 'Abhi nahi',
    aside: { title: 'Alag rakh diya', body: 'Kisi ko kuch nahi bheja gaya. Price {time} tak aapka hai: tab tak isi link par lautkar ise le sakte hain.', back: 'Price par lautein', no: 'Price ko mana karein' },
    who: {
      title: 'Kya yeh aap hain?',
      body: 'Bhai 6 digit ka code uske email par bhejta hai jise haan kehne ka haq hai.',
      pick: 'Code yahan bhejein',
      send: 'Code bhejein',
      sent: '6 digit ka code yahan bheja hai:',
      code: 'Code',
      again: 'Code dobara bhejein',
      yes: { sell: 'Haan, {usdt} USDT bechein', buy: 'Haan, {usdt} USDT kharidein' },
      no: 'Price ko mana karein',
      wrong: 'Code galat hai, ya uska time nikal gaya.',
      left: '{n} koshish baaki.',
      leftOne: 'Ek koshish baaki.',
      back: 'Price par lautein',
    },
    unsent: 'Code nahi ja paaya. Page phir se kholkar koshish karein.',
    unsaid: 'Yeh INRP2P tak nahi pahuncha, isliye kuch nahi badla. Page phir se kholkar koshish karein.',
    done: {
      title: 'Deal pakki',
      body: { sell: 'Deal {ref} khul gayi hai. USDT kahan bhejne hain, yeh dekhne ke liye apne email se andar aayein.', buy: 'Deal {ref} khul gayi hai. Rupaye kahan bhejne hain, yeh dekhne ke liye apne email se andar aayein.' },
      key: 'Deal kholein',
    },
    refused: ['Aapne mana kar diya', 'INRP2P ko bata diya hai. Jab chahein, naya price poochein.'],
    over: ['Is price ka time nikal gaya', 'Yeh {time} tak pakka tha. Market chalta rehta hai, isliye Bhai price thodi der hi rakhta hai.'],
    taken: ['Yeh deal ho chuki hai', 'Aapke account se kisi ne haan keh di. Deal dekhne ke liye andar aayein.'],
    closed: ['Yeh price band hai', 'Ise mana kar diya gaya, ya iski jagah naya price aa gaya.'],
    again: 'Naya price poochein',
    mine: 'Meri deals dekhein',
    says: {
      open: ['SIRF AAPKE LIYE', 'Yeh price maine {time} tak pakka rakha hai. Aapki haan aur code ke bina kuch nahi jaata.'],
      over: ['TIME NIKAL GAYA', 'Khidki par aakar phir poochiye. Aaj ka price laata hoon.'],
      done: ['HO GAYA', 'Paise chalte hi main bata dunga. Phone rakh sakte hain.'],
      refused: ['JAISA AAP KAHEIN', 'Woh price ab nahi raha. Jab chahein poochiye, naya price laata hoon.'],
      closed: ['PHIR POOCHIYE', 'Woh price ab nahi raha. Khidki par aaiye, aaj ka price laata hoon.'],
    },
  },
  deal: {
    heading: { sell: '{usdt} USDT bechein, ₹{inr} paayein', buy: '{usdt} USDT kharidein, ₹{inr} mein' },
    title: 'Aapke liye ek deal',
    sub: { sell: 'aapke apne bank mein, {usdt} USDT ke badle', buy: 'aap itne denge, aur {usdt} USDT aapke wallet mein aayenge' },
    rate: '1 USDT',
    until: 'Is time tak',
    signIn: 'Andar aakar yeh deal lein',
    take: 'Yeh deal lein',
    first: 'Jo pehle lega, deal usi ki, theek isi price par.',
    yours: 'Deal sirf aapki ho jaati hai, theek isi price par. Phir haan kehne ke liye teen minute milte hain.',
    safe: ['USDT Bhai ke paas rehte hain', 'Na {name} ke paas, na aapke. Rupaye pakke hone tak woh sirf isi deal ke address mein rehte hain.'],
    shut: { TAKEN: 'LE LI GAYI', DONE: 'HO GAYI', EXPIRED: 'TIME KHATAM', REVOKED: 'WAPAS LI', CLOSED: 'BAND' },
    over: {
      TAKEN: ['Yeh deal kisi ne le li', 'Koi andar aaya aur deal le gaya. Agar woh aap the, toh deal aapke account mein hai.'],
      DONE: ['Yeh deal ho chuki hai', 'Jisne li, woh ise apne account mein dekh raha hai.'],
      EXPIRED: ['Is link ka time nikal gaya', '{name} se naya link maangein, ya aaj ke price dekhein.'],
      REVOKED: ['{name} ne yeh link wapas le liya', 'Naya link maangein, ya aaj ke price dekhein.'],
      CLOSED: ['{name} abhi band hai', 'Shutter uthte hi yeh link phir chalega.'],
    },
    prices: '{name} ke price dekhein',
    desk: { no: 'Desk №{no}', line: 'INRP2P par apna kaam karne wala trader. Price uske apne hain.', done: 'Poori hui deals', time: 'Aam taur par lagte hain', minutes: '{n} min', prices: 'Aaj ke price' },
    mine: 'Aapke desks',
  },
  invite: {
    title: '{name} ne aapko bulaya hai',
    nobody: 'Aapko bulaya gaya hai',
    lede: 'USDT bechkar rupaye lein, ya USDT kharidein, market ke rate par.',
    rate: 'Abhi 1 USDT bechne par milte hain',
    lines: ['Poori amount ka ek hi price, aapke liye pakka', 'Rupaye bank mein aane tak USDT Bhai ke paas rehte hain', 'Rupaye seedhe aapke bank mein, UPI ya IMPS se'],
    key: 'Apna account kholein',
    note: 'Email ya Telegram se ek minute mein.',
    says: ['AAIYE', 'Dekhne ka koi paisa nahi. Price poochiye, dekhiye, phir tay kijiye.'],
  },
  quiet: {
    title: 'Bhai ke messages band karein?',
    body: 'Suggestion ke liye Bhai ab email ya message nahi karega. Jab chahein, app mein use phir chaalu kar sakte hain.',
    key: 'Messages band karein',
    done: ['Ab Bhai chup hai', 'App ke bahar woh aapko nahi likhega.'],
    gone: ['Yeh link ab nahi chalta', 'Bhai kya bheje, yeh app mein uske apne page par chunein.'],
    open: 'App kholein',
    stays: { title: 'Yeh aate rahenge', lines: ['Aapki deals ki khabar', 'Sign-in ke code', 'App ke andar Bhai ki baatein'] },
    says: ['KOI BAAT NAHI', 'Main khidki par hi hoon. Jab zaroorat ho, aa jaiye.'],
  },
};

export const LINK_WORDS: Record<Lang, LinkWords> = { en, hi, hg };
