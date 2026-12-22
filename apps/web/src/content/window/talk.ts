import type { Lang } from '../../i18n/lang.ts';

/**
 * What stands around a conversation with Bhai (ADR 0041). His own lines, and the ones a person can pick, are written by
 * the server and stay in English (DECISIONS D-47); the door to a person is a closed set of the server's words, so it is
 * said here in each language, English exactly as the server has it.
 */
export interface TalkWords {
  readonly title: string;
  /** Over the slip on a phone and beside it: what holds whatever he is asked. */
  readonly sure: { readonly title: string; readonly lines: readonly string[] };
  readonly says: string;
  readonly thinking: string;
  readonly moment: string;
  readonly look: string;
  readonly again: string;
  readonly you: string;
  readonly about: { readonly Selling: string; readonly Buying: string };
  readonly canSay: string;
  readonly ask: { readonly label: string; readonly own: string; readonly anything: string; readonly send: string };
  readonly answered: string;
  readonly failed: { readonly open: string; readonly answer: string; readonly act: string; readonly retry: string };
  /** The page is older than the server: only a reload helps. */
  readonly updated: { readonly title: string; readonly body: string; readonly key: string };
  readonly door: {
    readonly title: string;
    readonly deal: { readonly NONE: DoorWords; readonly CALLED: DoorWords; readonly JOINED: DoorWords };
    readonly desk: { readonly NONE: DoorWords; readonly OPEN: DoorWords };
    /** Where the answer comes, by the server's own words for it. */
    readonly reach: Readonly<Record<string, string>>;
  };
}
type DoorWords = readonly [title: string, detail: string];

const en: TalkWords = {
  title: 'Bhai',
  sure: { title: 'You can count on this', lines: ['I never ask for a code, a password or a key', 'I never say yes to a price for you', 'A person settles a disputed payment'] },
  says: 'Bhai says',
  thinking: 'Bhai is thinking',
  moment: 'One moment. Looking at where you are.',
  look: 'Let me look.',
  again: 'Start over',
  you: 'You',
  about: { Selling: 'Selling {amount}', Buying: 'Buying {amount}' },
  canSay: 'You can say',
  ask: { label: 'Ask Bhai', own: 'Or say it your way', anything: 'Ask me anything', send: 'Ask' },
  answered: 'A person at INRP2P answered',
  failed: {
    open: 'I could not look just now. Try again in a moment.',
    answer: 'I could not answer just now. Try again in a moment.',
    act: 'That did not go through. Try again in a moment.',
    retry: 'Try again',
  },
  updated: { title: 'INRP2P was just updated.', body: 'This page is the older one. Reload it and I’m right back. Nothing of yours was changed.', key: 'Reload' },
  door: {
    title: 'A person at INRP2P',
    deal: {
      NONE: ['Bring a person in', 'INRP2P joins this deal’s chat. The deal’s clock keeps running.'],
      CALLED: ['A person is on the way', 'They join the deal’s chat. The escrow stays as it is.'],
      JOINED: ['A person from INRP2P is in the chat', 'Write to them in the deal’s chat.'],
    },
    desk: {
      NONE: ['Ask a person', 'Someone at INRP2P answers {reach}.'],
      OPEN: ['A person has your question · {ref}', 'The answer comes {reach}.'],
    },
    reach: { 'here and on Telegram': 'here and on Telegram', 'here and in this browser': 'here and in this browser', 'here and by email': 'here and by email', here: 'here' },
  },
};

const hi: TalkWords = {
  title: 'भाई',
  sure: { title: 'यह हमेशा पक्का है', lines: ['मैं कभी कोड, पासवर्ड या key नहीं माँगता', 'आपकी तरफ़ से भाव को हाँ मैं कभी नहीं कहता', 'भुगतान पर विवाद हो तो फ़ैसला इंसान करता है'] },
  says: 'भाई कहता है',
  thinking: 'भाई सोच रहा है',
  moment: 'एक मिनट। देख रहा हूँ कि आप कहाँ तक पहुँचे।',
  look: 'देखता हूँ।',
  again: 'शुरू से',
  you: 'आप',
  about: { Selling: '{amount} बेच रहे हैं', Buying: '{amount} ख़रीद रहे हैं' },
  canSay: 'आप कह सकते हैं',
  ask: { label: 'भाई से पूछें', own: 'या अपने शब्दों में लिखें', anything: 'कुछ भी पूछें', send: 'पूछें' },
  answered: 'INRP2P के एक इंसान का जवाब',
  failed: {
    open: 'अभी देख नहीं पाया। थोड़ी देर में फिर कोशिश करें।',
    answer: 'अभी जवाब नहीं दे पाया। थोड़ी देर में फिर कोशिश करें।',
    act: 'यह नहीं हो पाया। थोड़ी देर में फिर कोशिश करें।',
    retry: 'फिर कोशिश करें',
  },
  updated: { title: 'INRP2P अभी-अभी नया हुआ है।', body: 'यह पेज पुराना है। इसे फिर से खोलें, मैं यहीं मिलूँगा। आपका कुछ नहीं बदला।', key: 'फिर से खोलें' },
  door: {
    title: 'INRP2P का कोई इंसान',
    deal: {
      NONE: ['इंसान को बुलाएँ', 'INRP2P इस सौदे की चैट में आएगा। सौदे की घड़ी चलती रहेगी।'],
      CALLED: ['एक इंसान आ रहे हैं', 'वे सौदे की चैट में आएँगे। भाई के पास रखे USDT वहीं रहेंगे।'],
      JOINED: ['INRP2P के एक इंसान चैट में हैं', 'उन्हें सौदे की चैट में लिखें।'],
    },
    desk: {
      NONE: ['इंसान से पूछें', 'INRP2P से कोई आपको {reach} जवाब देगा।'],
      OPEN: ['आपका सवाल एक इंसान के पास है · {ref}', 'जवाब {reach} आएगा।'],
    },
    reach: { 'here and on Telegram': 'यहाँ और Telegram पर', 'here and in this browser': 'यहाँ और इसी ब्राउज़र में', 'here and by email': 'यहाँ और ईमेल पर', here: 'यहीं' },
  },
};

const hg: TalkWords = {
  title: 'Bhai',
  sure: { title: 'Yeh hamesha pakka hai', lines: ['Main kabhi code, password ya key nahi maangta', 'Aapki taraf se price ko haan main kabhi nahi kehta', 'Payment par dispute ho to faisla insaan karta hai'] },
  says: 'Bhai kehta hai',
  thinking: 'Bhai soch raha hai',
  moment: 'Ek minute. Dekh raha hoon ki aap kahan tak pahunche.',
  look: 'Dekhta hoon.',
  again: 'Shuru se',
  you: 'Aap',
  about: { Selling: '{amount} bech rahe hain', Buying: '{amount} kharid rahe hain' },
  canSay: 'Aap keh sakte hain',
  ask: { label: 'Bhai se poochein', own: 'Ya apne shabdon mein likhein', anything: 'Kuch bhi poochein', send: 'Poochein' },
  answered: 'INRP2P ke ek insaan ka jawab',
  failed: {
    open: 'Abhi dekh nahi paaya. Thodi der mein phir koshish karein.',
    answer: 'Abhi jawab nahi de paaya. Thodi der mein phir koshish karein.',
    act: 'Yeh nahi ho paaya. Thodi der mein phir koshish karein.',
    retry: 'Phir koshish karein',
  },
  updated: { title: 'INRP2P abhi-abhi update hua hai.', body: 'Yeh page purana hai. Ise phir se kholein, main yahin milunga. Aapka kuch nahi badla.', key: 'Phir se kholein' },
  door: {
    title: 'INRP2P ka koi insaan',
    deal: {
      NONE: ['Insaan ko bulayein', 'INRP2P is deal ki chat mein aayega. Deal ki ghadi chalti rahegi.'],
      CALLED: ['Ek insaan aa rahe hain', 'Woh deal ki chat mein aayenge. Bhai ke paas rakhe USDT wahin rahenge.'],
      JOINED: ['INRP2P ke ek insaan chat mein hain', 'Unhe deal ki chat mein likhein.'],
    },
    desk: {
      NONE: ['Insaan se poochein', 'INRP2P se koi aapko {reach} jawab dega.'],
      OPEN: ['Aapka sawaal ek insaan ke paas hai · {ref}', 'Jawab {reach} aayega.'],
    },
    reach: { 'here and on Telegram': 'yahan aur Telegram par', 'here and in this browser': 'yahan aur isi browser mein', 'here and by email': 'yahan aur email par', here: 'yahin' },
  },
};

export const TALK_WORDS: Record<Lang, TalkWords> = { en, hi, hg };
