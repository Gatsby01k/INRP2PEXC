import type { Lang } from '../../i18n/lang.ts';

/** What is asked when a UPI ID is added or its limits change, and when an account, a wallet or a UPI ID is taken off. */
export interface UpiWords {
  readonly title: string;
  readonly added: string;
  readonly first: string;
  readonly another: string;
  readonly summary: string;
  readonly ready: string;
  readonly hint: string;
  readonly shape: string;
  readonly made: string;
  /** The name buyers check before they pay: the words before it, and after it. */
  readonly check: readonly [before: string, after: string];
  readonly per: string;
  readonly perHint: string;
  readonly day: string;
  readonly dayHint: string;
  readonly range: string;
  readonly below: string;
  readonly limitsOf: string;
  readonly limitsAbout: string;
  readonly limitsSummary: string;
  readonly save: string;
  readonly cancel: string;
  readonly done: string;
}

const en: UpiWords = {
  title: 'Add a UPI ID',
  added: 'UPI ID added',
  first: 'The UPI ID you are paid to and pay from. It works as soon as you add it.',
  another: 'One more UPI ID you are paid to and pay from. A code confirms it is you.',
  summary: 'Add UPI ID {vpa}',
  ready: '{vpa} is ready. Buyers can pay you up to {first} to it until your first deal to it is confirmed. Then your own limits apply.',
  hint: 'As your UPI app shows it under your profile.',
  shape: 'A UPI ID looks like name@bank.',
  made: 'Enter your own UPI ID, not one made from an account number.',
  check: ['Buyers see the name this UPI ID is registered under, and they check it is ', ' before paying. An ID in another name is paused at the first deal.'],
  per: 'Most in one payment',
  perHint: 'UPI itself takes up to ₹1,00,000. Larger deals go by bank transfer.',
  day: 'Most in a day (optional)',
  dayHint: 'Your bank’s daily UPI limit, if it has one.',
  range: 'One UPI payment is between ₹1 and ₹1,00,000.',
  below: 'A day’s limit cannot be below one payment’s.',
  limitsOf: 'Limits of {vpa}',
  limitsAbout: 'Larger deals are paid to you by bank transfer. A deal already open keeps the way it was opened with.',
  limitsSummary: 'Change the limits of {vpa}',
  save: 'Save',
  cancel: 'Cancel',
  done: 'Done',
};

const hi: UpiWords = {
  title: 'UPI ID जोड़ें',
  added: 'UPI ID जुड़ गई',
  first: 'जिस UPI ID पर आपको पैसे मिलते हैं और जिससे आप भेजते हैं। जोड़ते ही काम करती है।',
  another: 'एक और UPI ID, जिस पर पैसे मिलें और जिससे आप भेजें। कोड से पक्का होगा कि यह आप ही हैं।',
  summary: 'UPI ID {vpa} जोड़ें',
  ready: '{vpa} तैयार है। इस पर पहला सौदा पक्का होने तक ख़रीदार {first} तक भेज सकते हैं। फिर आपकी अपनी सीमा लागू होगी।',
  hint: 'जैसी आपके UPI ऐप की प्रोफ़ाइल में दिखती है।',
  shape: 'UPI ID ऐसी दिखती है: name@bank',
  made: 'अपनी UPI ID लिखें, खाता नंबर से बनी हुई नहीं।',
  check: ['ख़रीदार को वह नाम दिखता है जिस पर यह UPI ID बनी है। भेजने से पहले वे देखते हैं कि नाम ', ' ही है। दूसरे नाम की ID पहले ही सौदे पर रुक जाती है।'],
  per: 'एक बार में ज़्यादा से ज़्यादा',
  perHint: 'UPI में ₹1,00,000 तक जाते हैं। इससे बड़े सौदे बैंक ट्रांसफ़र से होते हैं।',
  day: 'दिन में ज़्यादा से ज़्यादा (चाहें तो)',
  dayHint: 'आपके बैंक की रोज़ की UPI सीमा, अगर है।',
  range: 'एक UPI भुगतान ₹1 से ₹1,00,000 के बीच होता है।',
  below: 'दिन की सीमा एक भुगतान की सीमा से कम नहीं हो सकती।',
  limitsOf: '{vpa} की सीमा',
  limitsAbout: 'इससे बड़े सौदों के रुपये बैंक ट्रांसफ़र से आएँगे। जो सौदा चल रहा है, वह वैसे ही चलेगा।',
  limitsSummary: '{vpa} की सीमा बदलें',
  save: 'सेव करें',
  cancel: 'रहने दें',
  done: 'ठीक है',
};

const hg: UpiWords = {
  title: 'UPI ID jodein',
  added: 'UPI ID jud gayi',
  first: 'Jis UPI ID par aapko paise milte hain aur jisse aap bhejte hain. Jodte hi kaam karti hai.',
  another: 'Ek aur UPI ID, jis par paise milein aur jisse aap bhejein. Code se pakka hoga ki yeh aap hi hain.',
  summary: 'UPI ID {vpa} jodein',
  ready: '{vpa} taiyaar hai. Is par pehli deal pakki hone tak kharidaar {first} tak bhej sakte hain. Phir aapki apni limit chalegi.',
  hint: 'Jaisi aapke UPI app ki profile mein dikhti hai.',
  shape: 'UPI ID aisi dikhti hai: name@bank',
  made: 'Apni UPI ID likhein, account number se bani hui nahi.',
  check: ['Kharidaar ko woh naam dikhta hai jis par yeh UPI ID bani hai. Bhejne se pehle woh dekhte hain ki naam ', ' hi hai. Doosre naam ki ID pehli hi deal par ruk jaati hai.'],
  per: 'Ek baar mein zyada se zyada',
  perHint: 'UPI mein ₹1,00,000 tak jaate hain. Isse badi deals bank transfer se hoti hain.',
  day: 'Din mein zyada se zyada (chahein to)',
  dayHint: 'Aapke bank ki roz ki UPI limit, agar hai.',
  range: 'Ek UPI payment ₹1 se ₹1,00,000 ke beech hoti hai.',
  below: 'Din ki limit ek payment ki limit se kam nahi ho sakti.',
  limitsOf: '{vpa} ki limit',
  limitsAbout: 'Isse badi deals ke rupaye bank transfer se aayenge. Jo deal chal rahi hai, woh waise hi chalegi.',
  limitsSummary: '{vpa} ki limit badlein',
  save: 'Save karein',
  cancel: 'Rehne dein',
  done: 'Theek hai',
};

export const UPI_WORDS: Record<Lang, UpiWords> = { en, hi, hg };

export interface ArchiveWords {
  readonly archive: string;
  readonly withdraw: string;
  readonly keep: string;
  readonly bank: string;
  readonly wallet: string;
  readonly upi: string;
  readonly pending: string;
  readonly why: string;
  /** The reasons as they are read here. What is written down for the record stays in English (`ArchiveDialog`). */
  readonly reasons: readonly [unused: string, closed: string, changed: string, other: string];
  readonly otherLike: string;
  readonly reason: string;
}

export const ARCHIVE_WORDS: Record<Lang, ArchiveWords> = {
  en: {
    archive: 'Archive {name}?',
    withdraw: 'Withdraw {name}?',
    keep: 'Keep it',
    bank: 'Nothing will be paid to this account again. It stays in your list as archived. To use it again, add it as a new account.',
    wallet: 'Nothing will be sent to this wallet again. It stays in your list as archived. To use it again, add it as a new wallet.',
    upi: 'No deal is paid to this UPI ID again, and you can no longer pay from it. A deal in progress keeps it until it finishes.',
    pending: 'We stop checking it, and nothing is ever paid to it. You can add another one.',
    why: 'Why?',
    reasons: ['No longer used', 'Account closed', 'Details changed', 'Other'],
    otherLike: 'A few words for the record',
    reason: 'Reason',
  },
  hi: {
    archive: '{name} हटाएँ?',
    withdraw: '{name} वापस लें?',
    keep: 'रहने दें',
    bank: 'इस खाते में अब पैसे नहीं भेजे जाएँगे। यह सूची में हटाए हुए खातों में रहेगा। फिर से चाहिए तो नया जोड़ें।',
    wallet: 'इस वॉलेट में अब कुछ नहीं भेजा जाएगा। यह सूची में हटाए हुए वॉलेट में रहेगा। फिर से चाहिए तो नया जोड़ें।',
    upi: 'इस UPI ID पर अब किसी सौदे के पैसे नहीं आएँगे, और आप इससे भेज नहीं पाएँगे। चल रहा सौदा पूरा होने तक इसी पर रहेगा।',
    pending: 'इसकी जाँच रुक जाएगी और इस पर कुछ नहीं भेजा जाएगा। आप दूसरी जोड़ सकते हैं।',
    why: 'क्यों?',
    reasons: ['अब इस्तेमाल नहीं करते', 'खाता बंद हो गया', 'जानकारी बदल गई', 'और कुछ'],
    otherLike: 'दो-चार शब्द लिख दें',
    reason: 'कारण',
  },
  hg: {
    archive: '{name} hatayein?',
    withdraw: '{name} wapas lein?',
    keep: 'Rehne dein',
    bank: 'Is account mein ab paise nahi bheje jayenge. Yeh list mein hataye hue accounts mein rahega. Phir se chahiye to naya jodein.',
    wallet: 'Is wallet mein ab kuch nahi bheja jayega. Yeh list mein hataye hue wallets mein rahega. Phir se chahiye to naya jodein.',
    upi: 'Is UPI ID par ab kisi deal ke paise nahi aayenge, aur aap isse bhej nahi payenge. Chal rahi deal poori hone tak isi par rahegi.',
    pending: 'Iski checking ruk jayegi aur is par kuch nahi bheja jayega. Aap doosri jod sakte hain.',
    why: 'Kyun?',
    reasons: ['Ab use nahi karte', 'Account band ho gaya', 'Details badal gayi', 'Aur kuch'],
    otherLike: 'Do-chaar shabd likh dein',
    reason: 'Kaaran',
  },
};
