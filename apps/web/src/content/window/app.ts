import type { Lang } from '../../i18n/lang.ts';

/** The workspace as an app on a phone (ADR 0035): getting it there, and the Android app's own update. */
export interface AppWords {
  readonly install: string;
  readonly home: string;
  readonly iphone: { readonly eyebrow: string; readonly title: string; readonly body: string; readonly steps: readonly [share: string, add: string, open: string] };
  readonly update: { readonly title: string; readonly body: string; readonly key: string; readonly later: string };
}

export const APP_WORDS: Record<Lang, AppWords> = {
  en: {
    install: 'Install the app',
    home: 'Add to Home Screen',
    iphone: {
      eyebrow: 'The app',
      title: 'INRP2P on your iPhone',
      body: 'From your Home Screen it opens in one tap, full screen, and tells you the moment your deal moves.',
      steps: ['Tap Share in Safari. On iOS 26 it is under •••', 'Choose Add to Home Screen', 'Tap Add. INRP2P opens from its own icon, full screen'],
    },
    update: { title: 'A new version of the app is here', body: 'Opens faster, and puts the USDT rate on your home screen.', key: 'Update', later: 'Not now' },
  },
  hi: {
    install: 'ऐप लगाएँ',
    home: 'होम स्क्रीन पर जोड़ें',
    iphone: {
      eyebrow: 'ऐप',
      title: 'आपके iPhone पर INRP2P',
      body: 'होम स्क्रीन से एक टैप में, पूरी स्क्रीन पर खुलता है और सौदा आगे बढ़ते ही आपको बताता है।',
      steps: ['Safari में Share दबाएँ। iOS 26 में यह ••• के नीचे है', 'Add to Home Screen चुनें', 'Add दबाएँ। INRP2P अपने ही आइकन से, पूरी स्क्रीन पर खुलेगा'],
    },
    update: { title: 'ऐप का नया वर्ज़न आ गया', body: 'जल्दी खुलता है, और USDT का भाव होम स्क्रीन पर दिखाता है।', key: 'अपडेट करें', later: 'अभी नहीं' },
  },
  hg: {
    install: 'App lagayein',
    home: 'Home Screen par jodein',
    iphone: {
      eyebrow: 'App',
      title: 'Aapke iPhone par INRP2P',
      body: 'Home Screen se ek tap mein, poori screen par khulta hai aur deal aage badhte hi aapko batata hai.',
      steps: ['Safari mein Share dabaayein. iOS 26 mein yeh ••• ke neeche hai', 'Add to Home Screen chunein', 'Add dabaayein. INRP2P apne hi icon se, poori screen par khulega'],
    },
    update: { title: 'App ka naya version aa gaya', body: 'Jaldi khulta hai, aur USDT ka price home screen par dikhata hai.', key: 'Update karein', later: 'Abhi nahi' },
  },
};
