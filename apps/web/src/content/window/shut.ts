import type { Lang } from '../../i18n/lang.ts';
import { NOT_FOUND } from '../errors.ts';

/** The window with its shutter down, at an address nothing answers on any host (`app/not-found.tsx`). */
export interface ShutWords {
  readonly heading: string;
  readonly body: string;
  /** The one key: to the home page on the site, to the workspace's start on the app's host. */
  readonly home: string;
  readonly back: string;
  readonly traders: string;
  readonly guides: string;
}

const { heading, body, home, back, traders, guides } = NOT_FOUND;

export const SHUT_WORDS: Record<Lang, ShutWords> = {
  en: { heading, body, home, back, traders, guides },
  hi: {
    heading: 'यह पेज यहाँ नहीं है।',
    body: 'हो सकता है पता ग़लत लिखा गया हो, या पेज कहीं और चला गया हो। INRP2P पर सब कुछ मुख्य पेज से शुरू होता है।',
    home: 'मुख्य पेज पर जाएँ',
    back: 'शुरुआत पर वापस',
    traders: 'ट्रेडरों के लिए',
    guides: 'या कोई गाइड पढ़ें',
  },
  hg: {
    heading: 'Yeh page yahan nahi hai.',
    body: 'Ho sakta hai address galat likha ho, ya page kahin aur chala gaya ho. INRP2P par sab kuch main page se shuru hota hai.',
    home: 'Main page par jaayein',
    back: 'Shuruaat par wapas',
    traders: 'Traders ke liye',
    guides: 'Ya koi guide padhein',
  },
};
