import type { Lang } from '../../i18n/lang.ts';

/**
 * What belongs to the person rather than to a page, over the wall's right (`(client)/layout.tsx`): their account, the
 * bell, the search that jumps anywhere, and the one notice the whole workspace may carry. The server sends the bar its
 * words in the language it is read in.
 */
export interface MenuWords {
  readonly menu: string;
  readonly account: string;
  readonly invite: string;
  readonly team: string;
  readonly sounds: { readonly label: string; readonly on: string; readonly off: string; readonly mute: string; readonly unmute: string };
  readonly signOut: string;
  readonly leaving: string;
  readonly roles: { readonly CLIENT_ADMIN: string; readonly CLIENT_TRADER: string; readonly CLIENT_VIEWER: string };
  readonly bell: string;
  readonly unread: string;
  readonly search: {
    readonly key: string;
    readonly title: string;
    readonly ask: string;
    readonly places: string;
    readonly none: string;
    /** After the keys drawn at its foot: ↑↓, ↵, and what opens it. */
    readonly move: string;
    readonly go: string;
    readonly or: string;
    readonly anywhere: string;
    readonly groups: { readonly pages: string; readonly desk: string; readonly account: string };
  };
  /** Payments are being matched by hand (ADR 0013): nobody should send one twice meanwhile. */
  readonly held: string;
  readonly contact: string;
}

const en: MenuWords = {
  menu: 'Account menu',
  account: 'Account & security',
  invite: 'Bring a bhai',
  team: 'Team',
  sounds: { label: 'Sounds', on: 'On', off: 'Off', mute: 'Turn the sounds off', unmute: 'Turn the sounds on' },
  signOut: 'Sign out',
  leaving: 'Signing out…',
  roles: { CLIENT_ADMIN: 'Administrator', CLIENT_TRADER: 'Trader', CLIENT_VIEWER: 'Viewer' },
  bell: 'Notifications',
  unread: '{count} unread',
  search: {
    key: 'Search',
    title: 'Go anywhere from here',
    ask: 'Where to?',
    places: 'Places',
    none: 'Nothing here by that name.',
    move: 'to move',
    go: 'to open',
    or: 'or',
    anywhere: 'anywhere',
    groups: { pages: 'Go to', desk: 'Your desk', account: 'Account' },
  },
  held: 'We are matching recent payments. If you have already paid, please do not pay again: your payment will find its deal.',
  contact: 'Contact the desk',
};

const hi: MenuWords = {
  menu: 'खाते का मेन्यू',
  account: 'खाता और सुरक्षा',
  invite: 'एक भाई लाएँ',
  team: 'टीम',
  sounds: { label: 'आवाज़ें', on: 'चालू', off: 'बंद', mute: 'आवाज़ें बंद करें', unmute: 'आवाज़ें चालू करें' },
  signOut: 'साइन आउट',
  leaving: 'साइन आउट हो रहा है…',
  roles: { CLIENT_ADMIN: 'एडमिन', CLIENT_TRADER: 'ट्रेडर', CLIENT_VIEWER: 'सिर्फ़ देखने वाले' },
  bell: 'भाई के संदेश',
  unread: '{count} नए',
  search: {
    key: 'खोजें',
    title: 'यहाँ से कहीं भी जाएँ',
    ask: 'कहाँ जाना है?',
    places: 'जगहें',
    none: 'इस नाम से यहाँ कुछ नहीं है।',
    move: 'से चुनें',
    go: 'से खोलें',
    or: 'या',
    anywhere: 'कहीं से भी',
    groups: { pages: 'यहाँ जाएँ', desk: 'आपका डेस्क', account: 'आपका खाता' },
  },
  held: 'हम हाल के भुगतान मिला रहे हैं। पैसे भेज चुके हैं तो दोबारा न भेजें, वे अपने सौदे से जुड़ जाएँगे।',
  contact: 'डेस्क को लिखें',
};

const hg: MenuWords = {
  menu: 'Account ka menu',
  account: 'Account aur security',
  invite: 'Ek bhai laayein',
  team: 'Team',
  sounds: { label: 'Sounds', on: 'Chalu', off: 'Band', mute: 'Sounds band karein', unmute: 'Sounds chalu karein' },
  signOut: 'Sign out',
  leaving: 'Sign out ho raha hai…',
  roles: { CLIENT_ADMIN: 'Admin', CLIENT_TRADER: 'Trader', CLIENT_VIEWER: 'Sirf dekhne wale' },
  bell: 'Bhai ke messages',
  unread: '{count} naye',
  search: {
    key: 'Search',
    title: 'Yahan se kahin bhi jaayein',
    ask: 'Kahan jaana hai?',
    places: 'Jagahein',
    none: 'Is naam se yahan kuch nahi hai.',
    move: 'se chunein',
    go: 'se kholein',
    or: 'ya',
    anywhere: 'kahin se bhi',
    groups: { pages: 'Yahan jaayein', desk: 'Aapka desk', account: 'Aapka account' },
  },
  held: 'Hum haal ke payments mila rahe hain. Paise bhej chuke hain toh dobara na bhejein, woh apni deal se jud jaayenge.',
  contact: 'Desk ko likhein',
};

export const MENU_WORDS: Record<Lang, MenuWords> = { en, hi, hg };
