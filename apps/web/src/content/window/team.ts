import type { Lang } from '../../i18n/lang.ts';
import type { Says } from './exchange.ts';

/** The team of an account: who acts for it, who has been asked to, and what each of them may do. */
export interface TeamWords {
  readonly title: string;
  readonly one: string;
  readonly many: string;
  readonly invite: string;
  readonly you: string;
  readonly since: string;
  readonly removed: string;
  readonly app: string;
  readonly roles: Readonly<Record<'ADMIN' | 'OPERATOR' | 'VIEWER', string>>;
  readonly change: string;
  readonly changeOf: string;
  readonly make: { readonly ADMIN: string; readonly OPERATOR: string };
  readonly remove: string;
  readonly waiting: { readonly title: string; readonly until: string; readonly expired: string; readonly sent: string; readonly withdraw: string; readonly withdrawOf: string };
  readonly may: { readonly title: string; readonly ADMIN: string; readonly OPERATOR: string; readonly note: string };
  readonly form: { readonly over: string; readonly title: string; readonly body: string; readonly email: string; readonly role: string; readonly ADMIN: string; readonly OPERATOR: string; readonly key: string };
  readonly sent: { readonly title: string; readonly body: string; readonly key: string };
  readonly sure: { readonly title: string; readonly body: string; readonly yes: string; readonly keep: string };
  /** The change needs a second way to confirm first (ADR 0026). */
  readonly factor: { readonly body: string; readonly key: string };
  readonly says: { readonly alone: Says; readonly many: Says; readonly member: Says };
}

const en: TeamWords = {
  title: 'Team',
  one: 'One person acts for {name}.',
  many: '{count} people act for {name}.',
  invite: 'Invite someone',
  you: 'you',
  since: 'since {date}',
  removed: 'removed',
  app: 'authenticator on',
  roles: { ADMIN: 'Administrator', OPERATOR: 'Operator', VIEWER: 'Viewer' },
  change: 'Change',
  changeOf: 'Change {email}',
  make: { ADMIN: 'Make administrator', OPERATOR: 'Make operator' },
  remove: 'Remove from team',
  waiting: { title: 'Asked to join', until: 'until {date}', expired: 'ran out', sent: 'email sent', withdraw: 'Withdraw', withdrawOf: 'Withdraw the invitation to {email}' },
  may: {
    title: 'Who can do what',
    ADMIN: 'Runs everything: the team, the desk, where the account is paid, and deals.',
    OPERATOR: 'Works the deals: prices, deal links, clients, confirming payments.',
    note: 'An administrator confirms every change here with a code, and the whole team is told by email.',
  },
  form: { over: 'Team', title: 'Invite someone', body: 'They sign in with this email and accept. The invitation is good for seven days.', email: 'Their email', role: 'They will be', ADMIN: 'Runs the account', OPERATOR: 'Works the deals', key: 'Send invitation' },
  sent: { title: 'Invitation sent', body: 'We emailed {email}. Once they sign in with it and accept, they are on this list, and everyone on the team is told.', key: 'Done' },
  sure: { title: 'Remove {email}?', body: 'They stop acting for the account at once and are signed out everywhere. Invitations they sent are withdrawn.', yes: 'Remove from team', keep: 'Keep' },
  factor: { body: 'First connect Telegram or an authenticator: it confirms every change to who can act for your account.', key: 'Account & security' },
  says: {
    alone: { led: 'JUST YOU SO FAR', line: 'Bring in someone to answer deals while you sleep. You choose what they can do.' },
    many: { led: 'I KNOW THEM ALL', line: 'Whoever answers, the deal is yours. I ask an administrator for a code before anyone new gets in.' },
    member: { led: 'YOU ARE IN', line: 'An administrator of this account decides who joins and what each person can do.' },
  },
};

const hi: TeamWords = {
  title: 'टीम',
  one: '{name} की तरफ़ से एक व्यक्ति काम करते हैं।',
  many: '{name} की तरफ़ से {count} लोग काम करते हैं।',
  invite: 'किसी को बुलाएँ',
  you: 'आप',
  since: '{date} से',
  removed: 'हटा दिए गए',
  app: 'authenticator चालू',
  roles: { ADMIN: 'एडमिन', OPERATOR: 'ऑपरेटर', VIEWER: 'सिर्फ़ देखने वाले' },
  change: 'बदलें',
  changeOf: '{email} को बदलें',
  make: { ADMIN: 'एडमिन बनाएँ', OPERATOR: 'ऑपरेटर बनाएँ' },
  remove: 'टीम से हटाएँ',
  waiting: { title: 'इन्हें बुलाया है', until: '{date} तक', expired: 'समय निकल गया', sent: 'ईमेल भेज दिया', withdraw: 'वापस लें', withdrawOf: '{email} का न्योता वापस लें' },
  may: {
    title: 'कौन क्या कर सकता है',
    ADMIN: 'सब कुछ: टीम, डेस्क, पैसा कहाँ आए, और सौदे।',
    OPERATOR: 'सौदे: भाव, सौदे के लिंक, ग्राहक, और पैसे पहुँचने की पुष्टि।',
    note: 'यहाँ हर बदलाव एडमिन कोड से पक्का करते हैं, और पूरी टीम को ईमेल से ख़बर जाती है।',
  },
  form: { over: 'टीम', title: 'किसी को बुलाएँ', body: 'वे इसी ईमेल से साइन इन करके हाँ कहेंगे। न्योता सात दिन चलेगा।', email: 'उनका ईमेल', role: 'वे होंगे', ADMIN: 'पूरा खाता सँभालेंगे', OPERATOR: 'सौदे सँभालेंगे', key: 'न्योता भेजें' },
  sent: { title: 'न्योता भेज दिया', body: '{email} पर ईमेल गया है। उससे साइन इन करके हाँ कहते ही वे इस सूची में आ जाएँगे, और पूरी टीम को ख़बर जाएगी।', key: 'ठीक है' },
  sure: { title: '{email} को हटाएँ?', body: 'वे इस खाते से उसी पल कुछ नहीं कर पाएँगे और हर जगह साइन आउट हो जाएँगे। उनके भेजे न्योते भी वापस हो जाएँगे।', yes: 'टीम से हटाएँ', keep: 'रहने दें' },
  factor: { body: 'पहले Telegram या authenticator जोड़ें: आपके खाते से कौन काम करे, इसका हर बदलाव उसी से पक्का होता है।', key: 'खाता और सुरक्षा' },
  says: {
    alone: { led: 'अभी सिर्फ़ आप हैं', line: 'किसी को साथ ले आएँ, जो आपके सोते हुए भी सौदों का जवाब दे। वे क्या कर सकें, यह आप तय करेंगे।' },
    many: { led: 'मैं सबको पहचानता हूँ', line: 'जवाब कोई भी दे, सौदा आपका है। किसी नए को अंदर लेने से पहले मैं एडमिन से कोड माँगता हूँ।' },
    member: { led: 'आप टीम में हैं', line: 'कौन जुड़े और कौन क्या कर सके, यह इस खाते के एडमिन तय करते हैं।' },
  },
};

const hg: TeamWords = {
  title: 'Aapki team',
  one: '{name} ki taraf se ek vyakti kaam karte hain.',
  many: '{name} ki taraf se {count} log kaam karte hain.',
  invite: 'Kisi ko bulayein',
  you: 'aap',
  since: '{date} se',
  removed: 'hata diye gaye',
  app: 'authenticator chalu',
  roles: { ADMIN: 'Admin', OPERATOR: 'Operator', VIEWER: 'Sirf dekhne wale' },
  change: 'Badlein',
  changeOf: '{email} ko badlein',
  make: { ADMIN: 'Admin banayein', OPERATOR: 'Operator banayein' },
  remove: 'Team se hatayein',
  waiting: { title: 'Inhe bulaya hai', until: '{date} tak', expired: 'time nikal gaya', sent: 'email bhej diya', withdraw: 'Wapas lein', withdrawOf: '{email} ka invite wapas lein' },
  may: {
    title: 'Kaun kya kar sakta hai',
    ADMIN: 'Sab kuch: team, desk, paisa kahan aaye, aur deals.',
    OPERATOR: 'Deals: price, deal ke links, clients, aur paise pahunchne ki pushti.',
    note: 'Yahan har badlaav admin code se pakka karte hain, aur poori team ko email se khabar jaati hai.',
  },
  form: { over: 'Team', title: 'Kisi ko bulayein', body: 'Woh isi email se sign in karke haan kahenge. Invite saat din chalega.', email: 'Unka email', role: 'Woh honge', ADMIN: 'Poora account sambhalenge', OPERATOR: 'Deals sambhalenge', key: 'Invite bhejein' },
  sent: { title: 'Invite bhej diya', body: '{email} par email gaya hai. Usse sign in karke haan kehte hi woh is list mein aa jayenge, aur poori team ko khabar jayegi.', key: 'Theek hai' },
  sure: { title: '{email} ko hatayein?', body: 'Woh is account se usi pal kuch nahi kar payenge aur har jagah sign out ho jayenge. Unke bheje invite bhi wapas ho jayenge.', yes: 'Team se hatayein', keep: 'Rehne dein' },
  factor: { body: 'Pehle Telegram ya authenticator jodein: aapke account se kaun kaam kare, iska har badlaav usi se pakka hota hai.', key: 'Account aur security' },
  says: {
    alone: { led: 'ABHI SIRF AAP HAIN', line: 'Kisi ko saath le aayein, jo aapke sote hue bhi deals ka jawab de. Woh kya kar sakein, yeh aap tay karenge.' },
    many: { led: 'SABKO PEHCHAANTA HOON', line: 'Jawab koi bhi de, deal aapki hai. Kisi naye ko andar lene se pehle main admin se code maangta hoon.' },
    member: { led: 'AAP TEAM MEIN HAIN', line: 'Kaun jude aur kaun kya kar sake, yeh is account ke admin tay karte hain.' },
  },
};

export const TEAM_WORDS: Record<Lang, TeamWords> = { en, hi, hg };
