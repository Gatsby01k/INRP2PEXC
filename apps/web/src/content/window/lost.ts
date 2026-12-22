import type { Lang } from '../../i18n/lang.ts';

/** An address inside the workspace that nothing answers (`app/(client)/not-found.tsx`). */
export interface LostWords {
  readonly heading: string;
  readonly body: string;
  readonly key: string;
}

export const LOST_WORDS: Record<Lang, LostWords> = {
  en: {
    heading: 'This page isn’t here.',
    body: 'The address may be mistyped, or what was here is gone. Everything else is where you left it.',
    key: 'Back to the start',
  },
  hi: {
    heading: 'यह पेज यहाँ नहीं है।',
    body: 'हो सकता है पता ग़लत लिखा गया हो, या जो यहाँ था वह हट गया हो। बाक़ी सब वहीं है जहाँ आपने छोड़ा था।',
    key: 'शुरुआत पर वापस',
  },
  hg: {
    heading: 'Yeh page yahan nahi hai.',
    body: 'Ho sakta hai address galat likha ho, ya jo yahan tha woh hat gaya ho. Baaki sab wahin hai jahan aapne chhoda tha.',
    key: 'Shuruaat par wapas',
  },
};
