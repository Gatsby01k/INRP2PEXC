import type { Lang } from '../../i18n/lang.ts';

/** Adding a bank account or a wallet, wherever it is asked for: the form, what is wrong with a field, the review, done. */
export interface AddWords {
  readonly bank: { readonly title: string; readonly about: string; readonly add: string; readonly summary: string; readonly now: string; readonly next: string };
  readonly wallet: { readonly title: string; readonly about: string; readonly add: string; readonly summary: string; readonly now: string; readonly nowSource: string; readonly next: string };
  readonly steps: { readonly label: string; readonly security: string; readonly details: string; readonly review: string };
  readonly field: {
    readonly holder: string; readonly holderHint: string; readonly ifsc: string; readonly ifscHint: string; readonly branch: string;
    readonly bank: string; readonly bankHint: string; readonly bankFrom: string; readonly bankType: string;
    readonly account: string; readonly again: string; readonly address: string; readonly addressHint: string; readonly addressOk: string; readonly addressCheck: string;
    readonly name: string; readonly nameHint: string; readonly nameLike: string; readonly paste: string; readonly usedTo: string;
  };
  readonly wrong: {
    readonly holder: string; readonly ifscNone: string; readonly ifsc: string; readonly bank: string; readonly accountNone: string; readonly account: string;
    readonly againNone: string; readonly again: string; readonly addressNone: string; readonly address: string; readonly name: string;
    readonly bankTwice: string; readonly walletTwice: string; readonly failed: string; readonly dropped: string; readonly other: string;
  };
  readonly purpose: Readonly<Record<'DESTINATION' | 'SOURCE' | 'BOTH', readonly [label: string, detail: string, whole: string]>>;
  readonly sealed: string;
  readonly review: string;
  readonly saved: string;
  readonly rails: string;
  readonly factsBank: string;
  readonly factsWallet: string;
  readonly factsTold: string;
  readonly factsCheck: string;
  readonly adding: string;
  readonly change: string;
  readonly back: string;
  readonly added: string;
  readonly done: string;
  readonly toDeal: string;
  readonly toRequest: string;
}

const en: AddWords = {
  bank: { title: 'Add a bank account', about: 'Rupees from the USDT you sell are paid here.', add: 'Add bank account', summary: 'Add this bank account', now: 'You can sell USDT now. The rupees from each deal come to this account.', next: 'Sell USDT now' },
  wallet: { title: 'Add a USDT wallet', about: 'A TRC20 wallet for the USDT you buy, or the one you send from.', add: 'Add wallet', summary: 'Add this wallet', now: 'You can buy USDT now. It is sent to this wallet.', nowSource: 'USDT you send from this wallet is known to be yours.', next: 'Buy USDT now' },
  steps: { label: 'Steps', security: 'Security', details: 'Details', review: 'Review' },
  field: {
    holder: 'Account holder', holderHint: 'Exactly as the bank has it.', ifsc: 'IFSC', ifscHint: 'On a cheque leaf or in your bank app, 11 characters.', branch: '{bank}, branch {branch}',
    bank: 'Bank', bankHint: 'Filled in from the IFSC', bankFrom: 'Filled in from the IFSC. Change it if it is wrong.', bankType: 'Type the bank’s name',
    account: 'Account number', again: 'Account number again', address: 'Wallet address', addressHint: 'USDT on TRON (TRC20) only. Paste it rather than typing it.', addressOk: 'A valid TRC20 address.', addressCheck: 'The address in groups of four, to check against your wallet',
    name: 'Name', nameHint: 'So that you recognise it.', nameLike: 'Treasury wallet', paste: 'Paste', usedTo: 'Used to',
  },
  wrong: {
    holder: 'Enter the name on the account.', ifscNone: 'Enter the branch IFSC.', ifsc: 'An IFSC is 11 characters: four letters, a zero, then six letters or digits.', bank: 'Enter the bank’s name.', accountNone: 'Enter the account number.', account: 'An account number has 9 to 18 digits.',
    againNone: 'Type the account number again.', again: 'The two numbers do not match.', addressNone: 'Paste the wallet address.', address: 'That is not a valid TRC20 address. Check every character.', name: 'Give the wallet a name you will recognise.',
    bankTwice: 'This account is already in your list.', walletTwice: 'This wallet is already in your list.', failed: 'That could not be saved. Try again.', dropped: 'The connection dropped before we got an answer. Try again: it will not be added twice.', other: 'That confirmed something else. Try again.',
  },
  purpose: { DESTINATION: ['Receive', 'USDT you buy', 'Receives the USDT you buy'], SOURCE: ['Send', 'USDT you sell', 'Sends the USDT you sell'], BOTH: ['Both', 'In and out', 'Sends and receives USDT'] },
  sealed: 'The number is sealed as soon as it is saved. After that everyone, you included, sees only its last four digits.',
  review: 'Review',
  saved: 'What will be saved',
  rails: 'Paid by IMPS, NEFT or RTGS',
  factsBank: 'Rupees from your deals go only to accounts on your list.',
  factsWallet: 'USDT is sent only to wallets on your list.',
  factsTold: 'Every administrator of your account is told.',
  factsCheck: 'Check the address against your wallet. A transfer to a wrong address cannot be taken back.',
  adding: 'Adding',
  change: 'Change details',
  back: 'Back',
  added: '{name} is on your account',
  done: 'Done',
  toDeal: 'Back to your deal',
  toRequest: 'Back to your request',
};

const hi: AddWords = {
  bank: { title: 'बैंक खाता जोड़ें', about: 'आपके बेचे USDT के रुपये यहाँ आएँगे।', add: 'बैंक खाता जोड़ें', summary: 'यह बैंक खाता जोड़ें', now: 'अब आप USDT बेच सकते हैं। हर सौदे के रुपये इसी खाते में आएँगे।', next: 'अभी USDT बेचें' },
  wallet: { title: 'USDT वॉलेट जोड़ें', about: 'ख़रीदे USDT के लिए TRC20 वॉलेट, या वह जिससे आप भेजते हैं।', add: 'वॉलेट जोड़ें', summary: 'यह वॉलेट जोड़ें', now: 'अब आप USDT ख़रीद सकते हैं। वे इसी वॉलेट में आएँगे।', nowSource: 'इस वॉलेट से भेजे USDT आपके ही माने जाएँगे।', next: 'अभी USDT ख़रीदें' },
  steps: { label: 'क़दम', security: 'सुरक्षा', details: 'जानकारी', review: 'जाँच' },
  field: {
    holder: 'खाताधारक', holderHint: 'ठीक वैसे, जैसे बैंक में है।', ifsc: 'IFSC', ifscHint: 'चेक पर या बैंक ऐप में, 11 अक्षर।', branch: '{bank}, शाखा {branch}',
    bank: 'बैंक', bankHint: 'IFSC से भर जाएगा', bankFrom: 'IFSC से भरा गया। ग़लत हो तो बदलें।', bankType: 'बैंक का नाम लिखें',
    account: 'खाता नंबर', again: 'खाता नंबर फिर से', address: 'वॉलेट का पता', addressHint: 'सिर्फ़ TRON (TRC20) पर USDT। लिखें नहीं, पेस्ट करें।', addressOk: 'TRC20 पता सही है।', addressCheck: 'पता चार-चार अक्षरों में, अपने वॉलेट से मिलाने के लिए',
    name: 'नाम', nameHint: 'ताकि आप इसे पहचान सकें।', nameLike: 'मेरा वॉलेट', paste: 'पेस्ट', usedTo: 'किस काम का',
  },
  wrong: {
    holder: 'खाते पर लिखा नाम भरें।', ifscNone: 'शाखा का IFSC भरें।', ifsc: 'IFSC में 11 अक्षर होते हैं: चार अक्षर, एक शून्य, फिर छह अक्षर या अंक।', bank: 'बैंक का नाम भरें।', accountNone: 'खाता नंबर भरें।', account: 'खाता नंबर में 9 से 18 अंक होते हैं।',
    againNone: 'खाता नंबर फिर से लिखें।', again: 'दोनों नंबर अलग हैं।', addressNone: 'वॉलेट का पता पेस्ट करें।', address: 'यह सही TRC20 पता नहीं है। हर अक्षर मिलाएँ।', name: 'वॉलेट को कोई पहचान वाला नाम दें।',
    bankTwice: 'यह खाता आपकी सूची में पहले से है।', walletTwice: 'यह वॉलेट आपकी सूची में पहले से है।', failed: 'सेव नहीं हुआ। फिर से कोशिश करें।', dropped: 'जवाब आने से पहले कनेक्शन टूट गया। फिर से कोशिश करें: दो बार नहीं जुड़ेगा।', other: 'उस कोड से कुछ और पक्का हुआ। फिर से कोशिश करें।',
  },
  purpose: { DESTINATION: ['पाने के लिए', 'जो USDT ख़रीदें', 'ख़रीदे USDT यहाँ आते हैं'], SOURCE: ['भेजने के लिए', 'जो USDT बेचें', 'बेचे USDT यहाँ से जाते हैं'], BOTH: ['दोनों', 'आना और जाना', 'USDT आते भी हैं, जाते भी हैं'] },
  sealed: 'नंबर सेव होते ही बंद हो जाता है। उसके बाद आप समेत सबको सिर्फ़ आख़िरी चार अंक दिखते हैं।',
  review: 'आगे',
  saved: 'यह सेव होगा',
  rails: 'IMPS, NEFT या RTGS से पैसे आएँगे',
  factsBank: 'आपके सौदों के रुपये सिर्फ़ आपकी सूची वाले खातों में जाते हैं।',
  factsWallet: 'USDT सिर्फ़ आपकी सूची वाले वॉलेट में जाते हैं।',
  factsTold: 'आपके खाते के हर एडमिन को ख़बर जाती है।',
  factsCheck: 'पता अपने वॉलेट से मिला लें। ग़लत पते पर भेजे USDT वापस नहीं आते।',
  adding: 'जुड़ रहा है',
  change: 'जानकारी बदलें',
  back: 'वापस',
  added: '{name} आपके खाते में जुड़ गया',
  done: 'ठीक है',
  toDeal: 'अपने सौदे पर वापस',
  toRequest: 'अपनी पर्ची पर वापस',
};

const hg: AddWords = {
  bank: { title: 'Bank account jodein', about: 'Aapke beche USDT ke rupaye yahan aayenge.', add: 'Bank account jodein', summary: 'Yeh bank account jodein', now: 'Ab aap USDT bech sakte hain. Har deal ke rupaye isi account mein aayenge.', next: 'Abhi USDT bechein' },
  wallet: { title: 'USDT wallet jodein', about: 'Kharide USDT ke liye TRC20 wallet, ya woh jisse aap bhejte hain.', add: 'Wallet jodein', summary: 'Yeh wallet jodein', now: 'Ab aap USDT kharid sakte hain. Woh isi wallet mein aayenge.', nowSource: 'Is wallet se bheje USDT aapke hi maane jayenge.', next: 'Abhi USDT kharidein' },
  steps: { label: 'Steps', security: 'Security', details: 'Details', review: 'Check' },
  field: {
    holder: 'Account holder', holderHint: 'Theek waise, jaise bank mein hai.', ifsc: 'IFSC', ifscHint: 'Cheque par ya bank app mein, 11 characters.', branch: '{bank}, branch {branch}',
    bank: 'Bank', bankHint: 'IFSC se bhar jayega', bankFrom: 'IFSC se bhara gaya. Galat ho to badlein.', bankType: 'Bank ka naam likhein',
    account: 'Account number', again: 'Account number phir se', address: 'Wallet address', addressHint: 'Sirf TRON (TRC20) par USDT. Type mat karein, paste karein.', addressOk: 'TRC20 address sahi hai.', addressCheck: 'Address chaar-chaar characters mein, apne wallet se milane ke liye',
    name: 'Naam', nameHint: 'Taaki aap ise pehchaan sakein.', nameLike: 'Mera wallet', paste: 'Paste', usedTo: 'Kis kaam ka',
  },
  wrong: {
    holder: 'Account par likha naam bharein.', ifscNone: 'Branch ka IFSC bharein.', ifsc: 'IFSC mein 11 characters hote hain: chaar letters, ek zero, phir chhe letters ya digits.', bank: 'Bank ka naam bharein.', accountNone: 'Account number bharein.', account: 'Account number mein 9 se 18 digits hote hain.',
    againNone: 'Account number phir se likhein.', again: 'Dono number alag hain.', addressNone: 'Wallet ka address paste karein.', address: 'Yeh sahi TRC20 address nahi hai. Har character milayein.', name: 'Wallet ko koi pehchaan wala naam dein.',
    bankTwice: 'Yeh account aapki list mein pehle se hai.', walletTwice: 'Yeh wallet aapki list mein pehle se hai.', failed: 'Save nahi hua. Phir se try karein.', dropped: 'Jawab aane se pehle connection toot gaya. Phir se try karein: do baar nahi judega.', other: 'Us code se kuch aur pakka hua. Phir se try karein.',
  },
  purpose: { DESTINATION: ['Paane ke liye', 'jo USDT kharidein', 'Kharide USDT yahan aate hain'], SOURCE: ['Bhejne ke liye', 'jo USDT bechein', 'Beche USDT yahan se jaate hain'], BOTH: ['Dono', 'aana aur jaana', 'USDT aate bhi hain, jaate bhi hain'] },
  sealed: 'Number save hote hi band ho jaata hai. Uske baad aap samet sabko sirf aakhri chaar digits dikhte hain.',
  review: 'Aage',
  saved: 'Yeh save hoga',
  rails: 'IMPS, NEFT ya RTGS se paise aayenge',
  factsBank: 'Aapki deals ke rupaye sirf aapki list wale accounts mein jaate hain.',
  factsWallet: 'USDT sirf aapki list wale wallets mein jaate hain.',
  factsTold: 'Aapke account ke har admin ko khabar jaati hai.',
  factsCheck: 'Address apne wallet se mila lein. Galat address par bheje USDT wapas nahi aate.',
  adding: 'Jud raha hai',
  change: 'Details badlein',
  back: 'Wapas',
  added: '{name} aapke account mein jud gaya',
  done: 'Theek hai',
  toDeal: 'Apni deal par wapas',
  toRequest: 'Apni slip par wapas',
};

export const ADD_WORDS: Record<Lang, AddWords> = { en, hi, hg };
