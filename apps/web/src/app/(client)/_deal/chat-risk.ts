/**
 * Bhai's guard over a deal's chat: the two ways a deal between strangers is lost in a conversation — it is moved off
 * INRP2P, or somebody asks to cancel it after the money has gone. What he says about each is the window's words
 * (`content/window/deal.ts`), in the person's language.
 */

/** What in a chat message takes a deal out of the escrow's reach, or undoes it after a payment. */
export type ChatRisk = 'contact' | 'cancel';

/** An Indian mobile number (with or without +91/0 and separators), never part of a longer run of digits. */
const PHONE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)/;
const APPS = /\b(?:whats\s*app|whatsapp|wa\.me|telegram|tele\s*gram|t\.me|signal|insta(?:gram)?|snap(?:chat)?|imo|call\s+me|dm\s+me|message\s+me\s+on)\b/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]{2,}/;
const HANDLE = /(?:^|\s)@[a-z0-9_]{4,32}\b/i;
const CANCEL = /\b(?:cancel|cancell?ed|cancelling|cancel\s+karo|cancel\s+kar\s+do|cancel\s+kardo|raddh?)\b/i;

/**
 * Whether a chat message moves the deal off the platform (a phone number, an app, an email, a handle) or asks to cancel
 * it. A heuristic, said as a warning beside the message, never a block: the words are the people's, the escrow is ours.
 */
export function chatRisk(text: string): ChatRisk | null {
  if (PHONE.test(text) || APPS.test(text) || EMAIL.test(text) || HANDLE.test(text)) return 'contact';
  if (CANCEL.test(text)) return 'cancel';
  return null;
}
