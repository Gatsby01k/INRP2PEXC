import type { Lang } from '../../i18n/lang.ts';

/**
 * The code that confirms a change (ADR 0026), on the slip that asks for it (`components/ConfirmIdentity.tsx`). It opens
 * over pages in any language, so it carries all three and takes the one it is drawn over; it loads with the slip, never
 * with a page.
 */
interface ByChat {
  readonly TELEGRAM: string;
  readonly EMAIL: string;
}
interface ByWay extends ByChat {
  readonly TOTP: string;
}

export interface ConfirmWords {
  readonly title: string;
  /** Over the ways to choose from, for whoever cannot see them side by side. */
  readonly ways: string;
  readonly names: ByWay;
  readonly label: ByWay;
  /** Where the code comes from: before it is asked for, on its way, and sent to `{to}`. */
  readonly app: string;
  readonly send: ByChat;
  readonly sending: ByChat;
  readonly sent: ByChat;
  readonly problems: {
    readonly many: string;
    readonly blocked: string;
    readonly silent: string;
    readonly unsent: string;
    readonly dropped: string;
    readonly tries: string;
    readonly code: string;
    readonly app: string;
  };
  readonly wait: string;
  readonly again: string;
  readonly cancel: string;
  readonly key: string;
  /** Nothing yet confirms a second time: the person signed in with their email and has no other way. */
  readonly needs: { readonly title: string; readonly body: string; readonly later: string; readonly key: string };
}

const en: ConfirmWords = {
  title: 'Confirm it’s you',
  ways: 'Confirm with',
  names: { TELEGRAM: 'Telegram', EMAIL: 'Email', TOTP: 'Authenticator' },
  label: { TELEGRAM: 'Code from Telegram', EMAIL: 'Code from your email', TOTP: 'Authenticator code' },
  app: 'Enter the six-digit code your authenticator app shows now.',
  send: { TELEGRAM: 'We send a six-digit code to your Telegram.', EMAIL: 'We send a six-digit code to your email.' },
  sending: { TELEGRAM: 'Sending a code to your Telegram…', EMAIL: 'Sending a code to your email…' },
  sent: { TELEGRAM: 'We sent a code to {to} in Telegram.', EMAIL: 'We sent a code to {to}.' },
  problems: {
    many: 'Too many codes in a short time. Wait a few minutes, or choose another way.',
    blocked: 'Telegram didn’t deliver it: the INRP2P bot may be blocked. Open it in Telegram and press Start, or choose another way.',
    silent: 'Telegram didn’t take the code just now. Try again, or choose another way.',
    unsent: 'We couldn’t send the code just now. Try again in a moment.',
    dropped: 'The connection dropped. Try again: nothing was changed.',
    tries: 'Too many tries. Wait a few minutes, then send a new code.',
    code: 'That code wasn’t accepted. Check the latest one, or send a new code.',
    app: 'That code wasn’t accepted. Enter the one your app shows now.',
  },
  wait: 'New code in {time}s',
  again: 'Send a new code',
  cancel: 'Cancel',
  key: 'Confirm',
  needs: {
    title: 'Add a second way to confirm',
    body: 'A change like this is confirmed somewhere other than where you signed in. In Account & security, add your email, Telegram or an authenticator app, then try again.',
    later: 'Not now',
    key: 'Open Account & security',
  },
};

const hi: ConfirmWords = {
  title: 'पक्का करें कि आप ही हैं',
  ways: 'कैसे पक्का करें',
  names: { TELEGRAM: 'Telegram', EMAIL: 'ईमेल', TOTP: 'Authenticator' },
  label: { TELEGRAM: 'Telegram पर आया कोड', EMAIL: 'ईमेल पर आया कोड', TOTP: 'authenticator का कोड' },
  app: 'authenticator ऐप में अभी जो छह अंक दिख रहे हैं, वे लिखें।',
  send: { TELEGRAM: 'आपके Telegram पर छह अंकों का कोड भेजते हैं।', EMAIL: 'आपके ईमेल पर छह अंकों का कोड भेजते हैं।' },
  sending: { TELEGRAM: 'आपके Telegram पर कोड भेज रहे हैं…', EMAIL: 'आपके ईमेल पर कोड भेज रहे हैं…' },
  sent: { TELEGRAM: 'Telegram पर {to} को कोड भेज दिया है।', EMAIL: '{to} पर कोड भेज दिया है।' },
  problems: {
    many: 'थोड़े समय में बहुत से कोड माँगे गए। कुछ मिनट रुकें, या दूसरा तरीक़ा चुनें।',
    blocked: 'Telegram ने कोड नहीं पहुँचाया। शायद INRP2P बॉट ब्लॉक है। उसे Telegram में खोलकर Start दबाएँ, या दूसरा तरीक़ा चुनें।',
    silent: 'Telegram ने अभी कोड नहीं लिया। फिर कोशिश करें, या दूसरा तरीक़ा चुनें।',
    unsent: 'कोड अभी नहीं जा पाया। थोड़ी देर में फिर कोशिश करें।',
    dropped: 'इंटरनेट बीच में टूट गया। फिर कोशिश करें, अब तक कुछ नहीं बदला है।',
    tries: 'बहुत बार कोशिश हुई। कुछ मिनट रुककर नया कोड भेजें।',
    code: 'यह कोड नहीं चला। सबसे नया कोड देखें, या नया भेजें।',
    app: 'यह कोड नहीं चला। ऐप में अभी जो दिख रहा है, वह लिखें।',
  },
  wait: '{time} सेकंड में नया कोड',
  again: 'नया कोड भेजें',
  cancel: 'रहने दें',
  key: 'पक्का करें',
  needs: {
    title: 'पक्का करने का दूसरा तरीक़ा जोड़ें',
    body: 'ऐसा बदलाव वहीं से पक्का नहीं होता जहाँ से आपने साइन इन किया है। खाते के पेज पर ईमेल, Telegram या authenticator ऐप जोड़ें, फिर दोबारा कोशिश करें।',
    later: 'अभी नहीं',
    key: 'खाता और सुरक्षा खोलें',
  },
};

const hg: ConfirmWords = {
  title: 'Pakka karein ki aap hi hain',
  ways: 'Kaise pakka karein',
  names: { TELEGRAM: 'Telegram', EMAIL: 'Email', TOTP: 'Authenticator' },
  label: { TELEGRAM: 'Telegram par aaya code', EMAIL: 'Email par aaya code', TOTP: 'Authenticator ka code' },
  app: 'Authenticator app mein abhi jo chhe digits dikh rahe hain, woh likhein.',
  send: { TELEGRAM: 'Aapke Telegram par chhe digits ka code bhejte hain.', EMAIL: 'Aapke email par chhe digits ka code bhejte hain.' },
  sending: { TELEGRAM: 'Aapke Telegram par code bhej rahe hain…', EMAIL: 'Aapke email par code bhej rahe hain…' },
  sent: { TELEGRAM: 'Telegram par {to} ko code bhej diya hai.', EMAIL: '{to} par code bhej diya hai.' },
  problems: {
    many: 'Thode time mein bahut se code maange gaye. Kuch minute rukein, ya doosra tareeka chunein.',
    blocked: 'Telegram ne code nahi pahunchaya. Shayad INRP2P bot block hai. Use Telegram mein kholkar Start dabaayein, ya doosra tareeka chunein.',
    silent: 'Telegram ne abhi code nahi liya. Phir koshish karein, ya doosra tareeka chunein.',
    unsent: 'Code abhi nahi ja paya. Thodi der mein phir koshish karein.',
    dropped: 'Internet beech mein toot gaya. Phir koshish karein, ab tak kuch nahi badla hai.',
    tries: 'Bahut baar koshish hui. Kuch minute rukkar naya code bhejein.',
    code: 'Yeh code nahi chala. Sabse naya code dekhein, ya naya bhejein.',
    app: 'Yeh code nahi chala. App mein abhi jo dikh raha hai, woh likhein.',
  },
  wait: '{time} second mein naya code',
  again: 'Naya code bhejein',
  cancel: 'Rehne dein',
  key: 'Pakka karein',
  needs: {
    title: 'Pakka karne ka doosra tareeka jodein',
    body: 'Aisa badlaav wahin se pakka nahi hota jahan se aapne sign in kiya hai. Account ke page par email, Telegram ya authenticator app jodein, phir dobara koshish karein.',
    later: 'Abhi nahi',
    key: 'Account aur security kholein',
  },
};

export const CONFIRM_WORDS: Record<Lang, ConfirmWords> = { en, hi, hg };
