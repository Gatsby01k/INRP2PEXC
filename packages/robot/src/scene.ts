import type { RobotConsent } from '@inrp2p/db';
import type { RobotBrief } from './brief.ts';
import type { PersonFacts } from './facts.ts';
import type { Journey } from './journey.ts';
import type { RobotWorld } from './world.ts';

/**
 * What Bhai is looking at when a person talks to him (ADR 0041): the person, the exchange, and — when there is one —
 * the deal the conversation is about, exactly as that person lives it. Everything he says or offers is a pure function
 * of this; nothing here is a guess, and nothing is another person's.
 *
 * A deal's facts are handed in by whoever already read the deal for this person (the web app, through the same
 * projections its pages use), so this module still never reaches into settlement, the ledger or the chain.
 */
export interface DealFacts {
  /** The reference the person knows the deal by: a client's trade, a trader's order. */
  readonly ref: string;
  /** Its page in the workspace. */
  readonly href: string;
  /** Whose seat the person sits in: the client of the trade, or the trader on its other side. */
  readonly as: 'CLIENT' | 'TRADER';
  /** The buyer of the USDT pays rupees; the seller locks the USDT and confirms the rupees. */
  readonly role: 'BUYER' | 'SELLER';
  readonly step: 'ESCROW' | 'PAY' | 'CONFIRM' | 'RELEASE' | 'DONE' | 'REFUND' | 'CANCELLED';
  readonly turn: 'BUYER' | 'SELLER' | 'INRP2P' | null;
  /** When the current step's time runs out; null when no clock runs. */
  readonly dueBy: string | null;
  /** Decimal amounts of record. */
  readonly usdt: string;
  readonly inr: string;
  /** How the rupees go, once chosen or filed. */
  readonly rail: string | null;
  /** When the buyer said it paid; null until then. */
  readonly filedAt: string | null;
  /** Step PAY: the buyer's time is up and only the final period is left. */
  readonly payFinal: boolean;
  /** Step CONFIRM: the seller's time is over — INRP2P is checking; nothing is cancelled for it. */
  readonly receiptLate: boolean;
  readonly dispute: { readonly ref: string; readonly status: 'OPEN' | 'PAID' | 'NOT_PAID'; readonly buyerAnswered: boolean } | null;
  /** Paused by INRP2P for a check. */
  readonly hold: boolean;
  /** A person of INRP2P in the deal's chat: nobody, called, or there. */
  readonly support: 'NONE' | 'CALLED' | 'JOINED';
  /** The deal's chat still takes messages (live, a week after closing, or while INRP2P is in). */
  readonly chatOpen: boolean;
  /** The seller's own USDT on its way into the escrow, as TRON shows it. */
  readonly deposit: { readonly state: 'NONE' | 'DETECTED' | 'CONFIRMED'; readonly amount: string | null; readonly exact: string | null };
  /** The seller's USDT on its way back out of the escrow, when the deal is being undone. */
  readonly back: { readonly status: 'WAITING' | 'SENDING' | 'SENT'; readonly amount: string } | null;
  /** Why a closed deal closed, as far as the record says. */
  readonly closed: 'NO_ESCROW' | 'NOT_PAID_IN_TIME' | 'DECIDED_UNPAID' | 'OTHER' | null;
  readonly receipt: boolean;
}

/** The person's open request on the Exchange, with what the search knows. */
export interface AskFacts {
  readonly ref: string;
  /** Traders online with this side; null when not known. */
  readonly tradersOnline: number | null;
  /** The USDT a trader online could take right now (whole units, said "about"); null when nothing or not known. */
  readonly readyNowUsdt: string | null;
}

export interface Scene {
  readonly now: Date;
  readonly channel: 'APP' | 'TELEGRAM';
  /** Null for a Telegram chat nobody linked. */
  readonly facts: PersonFacts | null;
  readonly journey: Journey | null;
  readonly world: RobotWorld;
  readonly brief: RobotBrief | null;
  /** The deal this conversation is about: the one whose page the person is on, else the one that waits on them. */
  readonly deal: DealFacts | null;
  readonly ask: AskFacts | null;
  /** The person's latest question to a person at INRP2P, if one is open or was answered lately — with the answer. */
  readonly question: { readonly ref: string; readonly status: 'OPEN' | 'ANSWERED'; readonly question?: string; readonly answer?: string | null } | null;
}

export type BeatTone = 'calm' | 'guard' | 'alert' | 'happy';

/** A figure of record shown with a beat. `until` makes it a live clock; otherwise `value` is said as it is. */
export interface BeatFact {
  readonly label: string;
  readonly value: string;
  readonly until?: string;
}

/** Something a person can say back, in their own voice. */
export interface Reply {
  readonly id: string;
  readonly say: string;
}

/**
 * What Bhai does for the person, within the person's own authority and never beyond it. None of these moves or
 * releases money, opens or decides a dispute, or accepts a price: those stay on the page's own controls, where a `GO`
 * leads. Each `DO` is one of the person's own commands, run in their session, checked again by the server.
 */
export type Act =
  /** INRP2P is asked into the deal's chat, with what the person said. */
  | { readonly type: 'CALL_PERSON'; readonly deal: string; readonly as: 'CLIENT' | 'TRADER'; readonly note: string }
  /** A question for the desk, with no deal behind it. */
  | { readonly type: 'ASK_PERSON'; readonly note: string }
  /** The person's own open request is withdrawn. */
  | { readonly type: 'STOP_LOOKING'; readonly request: string }
  | { readonly type: 'CONSENT'; readonly outreach: RobotConsent }
  | { readonly type: 'SNOOZE'; readonly playbook: string };

export type Move =
  | { readonly kind: 'GO'; readonly label: string; readonly href: string }
  | { readonly kind: 'DO'; readonly label: string; readonly act: Act };

/** The one door to a person at INRP2P, wherever the conversation stands. */
export interface PersonDoor {
  /** Into the deal's chat, or to the desk's questions. */
  readonly kind: 'DEAL' | 'DESK';
  readonly state: 'NONE' | 'CALLED' | 'JOINED' | 'OPEN' | 'ANSWERED';
  readonly ref: string | null;
  readonly title: string;
  readonly detail: string;
  /** The move that brings them in; null once someone already has it. */
  readonly act: Act | null;
}

/** One exchange of the dialogue: what Bhai says, what he shows, what the person can say back, what he can do. */
export interface Beat {
  /** The situation, and the reply that led here: `deal.pay.buyer`, `deal.pay.buyer>paid`. Logged as the intent. */
  readonly id: string;
  /** What it is about, in a few words: "Buying 500 USDT · IX-…"; null when it is about nothing in particular. */
  readonly about: string | null;
  readonly tone: BeatTone;
  /** A word for his visor's LEDs: four letters or so, as wide as the glass. */
  readonly visor: string;
  /** His words: what matters first, then at most two quieter lines. */
  readonly lines: readonly string[];
  readonly facts: readonly BeatFact[];
  readonly replies: readonly Reply[];
  readonly moves: readonly Move[];
  readonly person: PersonDoor;
  /** What a person at INRP2P answered to the person's last question — shown where the conversation opens. */
  readonly answered: { readonly ref: string; readonly question: string; readonly answer: string } | null;
  /** The server's clock when this was said: what a countdown counts from. */
  readonly now: string;
}
