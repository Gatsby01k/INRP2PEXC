import { sql } from 'kysely';
import { DomainError } from '@inrp2p/kernel';
import type { Db } from '@inrp2p/db';
import type { MindAnswer } from '@inrp2p/adapters';
import { waitingFactsOf } from '@inrp2p/quotes';
import { type AskDeps, HANDBOOK, type Intent, SECRETS, dealInWords, factsInWords, figuresGrounded, intentOf, ruleAnswer } from './answer.ts';
import { type DealWaiting, type RobotAction, briefFrom } from './brief.ts';
import { openCase } from './cases.ts';
import { beatLabel, beatText, consentBeat, doorOf, hearIn, hearsConsent, openBeat, plainBeat, reachOf, replyBeat, scriptOf, sentences } from './dialogue.ts';
import { personFacts } from './facts.ts';
import { journeyOf } from './journey.ts';
import { type RobotPolicy, currentRobotPolicy } from './policy.ts';
import type { Beat, BeatTone, DealFacts, Move, Scene } from './scene.ts';
import { PERSONA, type Quip, nod, otherScript, smallTalk, unknown, unread } from './voice.ts';
import { loadWorld } from './world.ts';

/**
 * A conversation with Bhai (ADR 0041), one exchange at a time, in the app or in the bot's chat.
 *
 * Whatever the person says — a line they picked, or their own words — is answered from the scene read fresh from the
 * record, so an answer is never about a state that has since moved. The order is the order of certainty and of cost:
 *
 * 1. The situation's own lines: what someone in exactly this spot says, heard by rule (English and Hinglish).
 * 2. The general questions every exchange is asked — and what people say to somebody rather than to a help page
 *    ("who are you", "how are you", a joke, an insult, a goodbye): he answers those as himself (`voice.ts`).
 * 3. A model — only when the owner switched it on and today's limit is not spent — first as a listener: if the question
 *    means one of the situation's lines, the model only names it and the answer is still the product's own, figures of
 *    record included. Only a question outside them is answered in the model's words, and those are checked.
 * 4. What he does not know, he says — in his own words, with what he can do instead and a person one tap away.
 *
 * A question reaches a person at INRP2P when the person asks for one, or taps the move that offers one (owner,
 * 2026-12-01: "he drops almost everything on a human"). Never behind the asker's back because a rule ran out: that made
 * him useless to them and filled the desk's queue with small talk.
 *
 * Nothing here moves money, decides anything, or acts for the person: a beat may offer a move, and the move is the
 * person's own command, run by them.
 */
export interface SayInput {
  readonly userId: string | null;
  readonly channel: 'APP' | 'TELEGRAM';
  readonly telegramChatId?: string | null;
  /** The person's own words… */
  readonly text?: string | null;
  /** …or the id of the line they picked from the beat they were shown. */
  readonly reply?: string | null;
  /** The deal the conversation is about, as the caller read it for this person; null when there is none. */
  readonly deal?: DealFacts | null;
  /** The deal that waits on the person, as the workspace's bar reads it — for what Bhai shows when no deal is in focus. */
  readonly waiting?: DealWaiting | null;
  /**
   * How Bhai gets a deal's facts when nothing put one in front of him and the person's own state says a deal is what
   * matters (`IN_DEAL`): the caller reads the client's trade by its reference, as its page would.
   */
  readonly dealOf?: ((tradeRef: string) => Promise<DealFacts | null>) | undefined;
}

export interface SayResult {
  readonly beat: Beat;
  /** What the person said, in words. */
  readonly said: string;
  readonly source: 'RULE' | 'AI' | 'CASE';
  readonly caseRef: string | null;
  /** The deal he spoke of — so a conversation that began with the person's own words can stay on it (`openScene`). */
  readonly deal: SceneDeal | null;
}

/** A deal as a conversation names it to stay on it. */
export interface SceneDeal {
  readonly ref: string;
  readonly as: 'CLIENT' | 'TRADER';
}

const sceneDeal = (scene: Scene): SceneDeal | null => (scene.deal ? { ref: scene.deal.ref, as: scene.deal.as } : null);

interface Loaded {
  readonly scene: Scene;
  readonly policy: RobotPolicy;
  readonly readyNowUsdt: string | null;
}

type SceneInput = Pick<SayInput, 'userId' | 'channel' | 'deal' | 'waiting' | 'dealOf'>;

async function load(db: Db, input: SceneInput): Promise<Loaded> {
  const [policy, world, f] = await Promise.all([currentRobotPolicy(db), loadWorld(db), input.userId ? personFacts(db, input.userId) : Promise.resolve(null)]);
  const request = f?.member?.lastRequest ?? null;
  const [waiting, question] = await Promise.all([
    request?.waitingUntil && (request.status === 'OPEN' || request.status === 'QUOTED') ? waitingFactsOf(db, request.id) : Promise.resolve(null),
    f
      ? db.selectFrom('robot_case').select(['ref', 'status', 'question', 'answer'])
          .where('user_id', '=', f.userId).where('status', 'in', ['OPEN', 'ANSWERED'])
          .where('created_at', '>', new Date(world.now.getTime() - 30 * 86_400_000))
          .orderBy('created_at', 'desc').limit(1).executeTakeFirst()
      : Promise.resolve(undefined),
  ]);
  const journey = f ? journeyOf(f, world.now) : null;
  const asked = question ? { ref: question.ref, status: question.status === 'ANSWERED' ? ('ANSWERED' as const) : ('OPEN' as const), question: question.question, answer: question.answer } : null;
  const brief = f && journey ? briefFrom(f, journey, world, { deal: input.waiting ?? null, tradersOnline: waiting?.tradersOnline ?? null, question: asked }) : null;
  // No deal in front of him, and a deal under way is what matters for this person: its facts, read by the caller.
  let deal = f ? (input.deal ?? null) : null;
  if (!deal && brief?.kind === 'DEAL' && input.dealOf && f?.member?.openTrades[0]) deal = await input.dealOf(f.member.openTrades[0].ref);
  return {
    policy,
    readyNowUsdt: waiting?.readyNowUsdt ?? null,
    scene: {
      now: world.now, channel: input.channel, facts: f, journey, world, brief,
      deal,
      ask: request && waiting ? { ref: request.ref, tradersOnline: waiting.tradersOnline, readyNowUsdt: waiting.readyNowUsdt } : null,
      question: asked ? { ref: asked.ref, status: asked.status, question: asked.question, answer: asked.answer } : null,
    },
  };
}

/** What Bhai says first when a person turns to him: read, not logged. */
export async function openConversation(db: Db, input: SceneInput): Promise<Beat> {
  return (await openScene(db, input)).beat;
}

/**
 * The same, with the deal he chose to speak of — so the conversation can stay on it: every later line then reads that
 * one deal instead of looking through all of the person's deals again for the one that matters.
 */
export async function openScene(db: Db, input: SceneInput): Promise<{ readonly beat: Beat; readonly deal: SceneDeal | null }> {
  const { scene } = await load(db, input);
  return { beat: openBeat(scene), deal: sceneDeal(scene) };
}

async function aiAnsweredToday(db: Db): Promise<number> {
  const r = await db.selectFrom('robot_exchange').select((eb) => eb.fn.countAll<string>().as('n')).where('source', '=', 'AI').where('created_at', '>', sql<Date>`inrp2p_now() - interval '24 hours'`).executeTakeFirstOrThrow();
  return Number.parseInt(r.n, 10);
}

const go = (action: RobotAction | null): Move[] => (action ? [{ kind: 'GO', label: action.label, href: action.href }] : []);

/** Words that need no answer beyond a nod. */
const NOD = /^(ok(ay)?|k|kk|fine|got it|understood|alright|theek( hai)?|thik hai|accha|acha|haan?|yes|yep|hmm+|cool|great|nice|done|sahi|perfect)[.! ]*$/i;

/** What a newcomer means by "is this a scam?": a question about the place, not a payment of theirs gone wrong. */
const DOUBT = /\b(scam|fraud|fake|legit|cheat|trust)\b/i;

const MIND_TONES: ReadonlySet<string> = new Set(['calm', 'happy', 'guard']);
/** The word on his visor for a line the model said: how he feels saying it. */
const MIND_VISOR: Record<string, string> = { happy: 'YES!', guard: 'CARE', calm: 'OK' };

export async function converse(db: Db, deps: AskDeps, input: SayInput): Promise<SayResult> {
  const text = (input.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  const picked = typeof input.reply === 'string' ? input.reply.trim().slice(0, 40) : '';
  if (!text && !picked) throw new DomainError('INVALID_ARGUMENT', 'ask something', { field: 'text' });
  const { scene, policy, readyNowUsdt } = await load(db, input);
  const f = scene.facts;
  const reach = reachOf(scene);

  const log = async (r: Omit<SayResult, 'deal'>, caseId: string | null): Promise<SayResult> => {
    await db.insertInto('robot_exchange')
      .values({ user_id: input.userId, channel: input.channel, intent: beatLabel(r.beat.id), source: r.source, question: r.said.slice(0, 1000) || '—', answer: beatText(r.beat).slice(0, 2000) || '—', case_id: caseId })
      .execute();
    return { ...r, deal: sceneDeal(scene) };
  };
  const rule = (beat: Beat, said: string): Promise<SayResult> => log({ beat, said, source: 'RULE', caseRef: null }, null);

  /**
   * The question goes to a person at INRP2P, with what Bhai knew — or, with no account behind the chat, where to write.
   * `question` is what the desk reads: the person's words, with what they had just asked him when "a person" was all
   * they then said.
   */
  const handOff = async (intro: string, label: string, said: string, question: string = said): Promise<SayResult> => {
    if (!input.userId && !input.telegramChatId) {
      return log({ beat: plainBeat(scene, label, 'calm', 'HELP', [`Write to ${deps.deskEmail ?? 'the INRP2P desk'} and a person at INRP2P answers you.`], [], said), said, source: 'CASE', caseRef: null }, null);
    }
    if (!input.userId) {
      return log({ beat: plainBeat(scene, label, 'calm', 'HELP', [`Connect this chat to your INRP2P account (Account & security → Telegram) and I can pass it to a person — or write to ${deps.deskEmail ?? 'the INRP2P desk'}.`], [], said), said, source: 'CASE', caseRef: null }, null);
    }
    const c = await openCase(db, {
      userId: input.userId, clientId: f?.member?.clientId ?? null, channel: input.channel, telegramChatId: input.channel === 'TELEGRAM' ? (input.telegramChatId ?? null) : null,
      question,
      context: { stage: scene.brief?.kind ?? null, scene: scriptOf(scene).id, deal: scene.deal?.ref ?? null, facts: factsInWords(f, scene.world, scene.brief, scene.deal).slice(0, 1500) },
    });
    // Read again as it now stands: the door shows the question is with a person.
    const after: Scene = { ...scene, question: { ref: c.ref, status: 'OPEN' } };
    return log({ beat: plainBeat(after, label, 'calm', 'HELP', [intro, `A person at INRP2P has it (${c.ref}) — the answer comes ${reach}.`], [], said), said, source: 'CASE', caseRef: c.ref }, c.id);
  };

  /**
   * The move that brings a human in: into this deal's chat, or the question to the desk — the person's own tap. (In the
   * bot's chat, where there is nothing to tap, `askRobot` makes the move for them.)
   */
  const personMove = (said: string): Move[] => {
    if (!f) return [];
    const door = doorOf(scene, said);
    return door.act ? [{ kind: 'DO', label: door.kind === 'DEAL' ? 'Bring a person in' : 'Ask a person', act: door.act }] : [];
  };
  /** A human, offered beside what he said — not needed, only there. In the bot's chat he says the word that does it. */
  const offerPerson = (said: string): Move[] => (scene.channel === 'APP' ? personMove(said) : []);
  const say = (q: Quip, id: string, said: string): Beat => plainBeat(scene, id, q.tone, q.visor, q.lines, [...(q.moves ?? []), ...(q.person ? offerPerson(said) : [])], said);

  // A line the person picked: the scene's own answer to it — or, when the scene has moved on, what is true now.
  if (picked) {
    const r = replyBeat(scene, picked);
    return r ? rule(r.beat, r.said) : rule(openBeat(scene), text || picked);
  }

  // A secret offered or asked about is never handled in a chat.
  if (SECRETS.test(text) && /\b(my|here is|share|send|give|tell)\b/i.test(text)) {
    return rule(plainBeat(scene, 'secret', 'guard', 'NO!', ['Never share a password, a sign-in code, a private key or a seed phrase — not even with INRP2P.', 'Nobody here will ever ask for one.'], [], text), text);
  }
  if (NOD.test(text)) return rule(say(nod(text), 'nod', text), text);

  const intent: Intent = intentOf(text);
  // Asking for a person outranks everything a rule could say instead.
  if (intent === 'HUMAN') {
    const d = scene.deal;
    if (d && d.chatOpen && scene.channel === 'APP') {
      if (d.support !== 'NONE') return rule(plainBeat(scene, 'human', 'calm', 'HELP', [d.support === 'JOINED' ? 'A person from INRP2P is already in this deal’s chat.' : 'A person is already on the way to this deal’s chat.', 'Write to them there.'], [{ kind: 'GO', label: 'Open the deal’s chat', href: `${d.href}#deal-chat` }], text), text);
      return rule(plainBeat(scene, 'human', 'calm', 'HELP', ['Of course.', 'One tap, and a person from INRP2P joins this deal’s chat. The escrow stays as it is.'], [{ kind: 'DO', label: 'Bring a person in', act: { type: 'CALL_PERSON', deal: d.ref, as: d.as, note: '' } }], text), text);
    }
    // "Person", said right after a question he could not answer, is about that question: the desk reads both.
    const prev = input.userId && text.split(' ').length <= 6
      ? await db.selectFrom('robot_exchange').select(['question']).where('user_id', '=', input.userId).where('channel', '=', input.channel).where('source', '<>', 'CASE')
          .where('created_at', '>', sql<Date>`inrp2p_now() - interval '10 minutes'`).orderBy('created_at', 'desc').limit(1).executeTakeFirst()
      : undefined;
    return handOff('On it — getting you a person.', 'HUMAN', text, prev && prev.question !== '—' ? `${prev.question.slice(0, 600)}\n— ${text}` : text);
  }

  // 1. The situation's own lines.
  const heard = hearIn(scene, text);
  if (heard) {
    const r = replyBeat(scene, heard);
    if (r) return rule(r.beat, text);
  }

  // What he may send is the person's own to change from anywhere.
  if (f && hearsConsent(text)) return rule(consentBeat(scene, text), text);

  // 2. What people say to somebody, and the general questions.
  const mindOn = policy.answers === 'AI' && deps.mind !== null;
  const talk = smallTalk(intent, scene, text, { model: mindOn });
  if (talk) return rule(say(talk, intent, text), text);
  // "I don't get it": where things stand, said again from the top — his first line is the simplest one he has.
  if (intent === 'CONFUSED' && f) {
    const open = openBeat(scene);
    return rule({ ...open, id: intent, lines: ['No problem — let me put it simply.', open.lines.join(' ')] }, text);
  }
  if (intent === 'GREETING' || intent === 'STATUS' || intent === 'HELP') {
    if (!f) {
      const words = intent === 'STATUS'
        ? 'Connect this chat to your INRP2P account (Account & security → Telegram) and I’ll tell you exactly where your requests and deals stand.'
        : intent === 'HELP'
          ? 'Ask me anything — today’s rate, how selling or buying works, fees, safety, or how to become a trader. Want a human? Say "person" and I pass your question to someone at INRP2P.'
          : 'Hey! I’m Bhai — INRP2P’s robot. Connect your Telegram in your INRP2P workspace and I’ll tell you about your own deals right here.';
      return rule(plainBeat(scene, intent, 'happy', 'HI!', sentences(words), [], text), text);
    }
    if (intent === 'HELP' && scene.channel === 'TELEGRAM') {
      return rule(plainBeat(scene, 'HELP', 'calm', 'HI!', ['Ask me anything — where your deal or request is, today’s rate, how selling or buying works, fees, safety, or how to become a trader.', 'Want a human? Say "person" and I pass your question to someone at INRP2P.'], [], text), text);
    }
    // Where things stand is exactly what he says first — after a hello back, when they said hello.
    const open = openBeat(scene);
    if (intent === 'GREETING') return rule({ ...open, id: intent, tone: open.tone === 'calm' ? 'happy' : open.tone, visor: open.tone === 'calm' ? 'HI!' : open.visor, lines: ['Hey! Bhai here.', open.lines.join(' ')] }, text);
    return rule({ ...open, id: intent }, text);
  }
  if (intent === 'PAYMENT_ISSUE' && scene.deal) {
    const d = scene.deal;
    return rule(plainBeat(scene, 'PAYMENT_ISSUE', 'guard', 'LOCK', [
      d.dispute?.status === 'OPEN' ? `Breathe — ${d.ref} is with INRP2P: a person decides it from the banks’ records.` : `Okay, I see ${d.ref}. The USDT stays locked in escrow while anything is unclear.`,
      d.dispute?.status === 'OPEN' ? 'The USDT stays locked until then — nothing is lost while it checks.' : 'If money you expected has not arrived, say so on the deal — INRP2P then checks both sides and decides. Never release before the rupees are in your account.',
    ], [{ kind: 'GO', label: 'Open the deal', href: d.href }], text), text);
  }
  // "Is this a scam?" with no payment of theirs in play is a question about the place: he answers it.
  const asked: Intent = intent === 'PAYMENT_ISSUE' && !f?.member?.openTrades[0] && DOUBT.test(text) ? 'SAFETY' : intent;
  const general = ruleAnswer(asked, f, scene.world, scene.brief, readyNowUsdt, text);
  if (general) {
    const tone: BeatTone = asked === 'SAFETY' || asked === 'NETWORK' ? 'guard' : 'calm';
    const visor = asked === 'RATE' || asked === 'DEAL' ? '₹' : asked === 'SAFETY' ? 'SAFE' : asked === 'NETWORK' ? 'TRON' : asked === 'TIME' ? 'FAST' : asked === 'HOW_SELL' || asked === 'HOW_BUY' ? 'EASY' : 'OK';
    // Documents: he says what the product says, and a person is there for the rest — offered, not sent for.
    return rule(plainBeat(scene, asked, tone, visor, sentences(general.text), [...go(general.action), ...(asked === 'DOCUMENTS' ? offerPerson(text) : [])], text), text);
  }
  // Money of theirs that did not arrive, and no open deal to look at: a person is the answer — theirs to call.
  if (intent === 'PAYMENT_ISSUE') {
    return rule(plainBeat(scene, 'PAYMENT_ISSUE', 'guard', 'HMM?', [
      'I don’t see an open deal of yours right now.',
      scene.channel === 'TELEGRAM' ? 'If money is stuck from an earlier deal, a person at INRP2P looks at it with you — have the deal’s reference or your bank’s ready.' : 'If money is stuck from an earlier deal, one tap and a person at INRP2P looks at it with you — have the deal’s reference or your bank’s ready.',
    ], personMove(text), text), text);
  }

  // 3. The model, when it is on and today's limit is not spent — a listener first, a speaker only after.
  if (mindOn && deps.mind && (await aiAnsweredToday(db)) < policy.aiDailyLimit) {
    const facts = factsInWords(f, scene.world, scene.brief, scene.deal);
    const lines = scriptOf(scene).options.map((o) => ({ id: o.id, say: o.say }));
    // The exchanges just before, from the record — never from the browser — so "and if they don't?" is understood.
    const last = input.userId
      ? await db.selectFrom('robot_exchange').select(['question', 'answer']).where('user_id', '=', input.userId).where('channel', '=', input.channel)
          .where('created_at', '>', sql<Date>`inrp2p_now() - interval '10 minutes'`).orderBy('created_at', 'desc').limit(3).execute()
      : [];
    const [latest, ...older] = last.map((x) => ({ said: x.question.slice(0, 300), heard: x.answer.slice(0, 600) }));
    const reply: MindAnswer | null = await deps.mind.answer({ persona: PERSONA, handbook: HANDBOOK, facts, question: text, lines, before: latest ?? null, earlier: older.reverse() }).catch((e: unknown) => {
      deps.onMindError?.(e);
      return null;
    });
    // The model could not be asked at all: that is not an answer of its own — it uses none of today's limit, and he
    // says he does not know, exactly as he would with no model.
    if (reply === null) return rule(say(otherScript(text) ? unread(scene) : unknown(scene, text), 'OTHER', text), text);
    if (reply.pick) {
      const r = replyBeat(scene, reply.pick);
      if (r) return log({ beat: r.beat, said: text, source: 'AI', caseRef: null }, null);
    }
    const label = /^[A-Z_]{2,30}$/.test(reply.intent) ? reply.intent : 'OTHER';
    const said = reply.answer.trim().slice(0, 700);
    const sound = said.length > 0 && figuresGrounded(said, `${HANDBOOK}\n${facts}`) && !SECRETS.test(said.replace(/never (share|ask)[^.]*\./gi, ''));
    // A figure he was not given, a secret, or nothing at all: not said. He does not know, and says that instead.
    if (!sound) return log({ beat: say(unknown(scene, text), label, text), said: text, source: 'AI', caseRef: null }, null);
    const tone: BeatTone = reply.tone && MIND_TONES.has(reply.tone) ? reply.tone : 'calm';
    // A person, when the model judged this needs one: offered beside its answer, the person's own tap.
    return log({ beat: plainBeat(scene, label, tone, reply.handoff ? 'HELP' : MIND_VISOR[tone]!, sentences(said), reply.handoff ? personMove(text) : [], text), said: text, source: 'AI', caseRef: null }, null);
  }
  // 4. He does not know — and says so.
  return rule(say(otherScript(text) ? unread(scene) : unknown(scene, text), 'OTHER', text), text);
}

/**
 * "A person", asked for outright with no deal's chat to bring them into: the desk's question queue, with whatever the
 * person said and what Bhai knew. One open question per person — a second joins it.
 */
export async function askPerson(db: Db, input: SceneInput & Pick<SayInput, 'telegramChatId'> & { readonly note: string | null }): Promise<SayResult> {
  if (!input.userId) throw new DomainError('INVALID_ARGUMENT', 'no account behind this chat');
  const { scene } = await load(db, input);
  const said = (input.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000) || 'I would like to talk to a person.';
  const c = await openCase(db, {
    userId: input.userId, clientId: scene.facts?.member?.clientId ?? null, channel: input.channel, telegramChatId: input.channel === 'TELEGRAM' ? (input.telegramChatId ?? null) : null,
    question: said,
    context: { stage: scene.brief?.kind ?? null, scene: scriptOf(scene).id, deal: scene.deal?.ref ?? null, facts: factsInWords(scene.facts, scene.world, scene.brief, scene.deal).slice(0, 1500) },
  });
  const after: Scene = { ...scene, question: { ref: c.ref, status: 'OPEN' } };
  const beat = plainBeat(after, 'HUMAN', 'calm', 'HELP', ['Done.', `A person at INRP2P has it (${c.ref}); the answer comes ${reachOf(scene)}.`], [], said);
  await db.insertInto('robot_exchange').values({ user_id: input.userId, channel: input.channel, intent: 'HUMAN', source: 'CASE', question: said, answer: beatText(beat).slice(0, 2000), case_id: c.id }).execute();
  return { beat, said, source: 'CASE', caseRef: c.ref, deal: sceneDeal(scene) };
}

/**
 * What Bhai knows when a person asks for a human through him, for the desk's eyes only: the situation, the deal, what
 * the person told him in their own words, and where they stand — the story nobody then has to tell twice.
 */
export async function sceneBrief(db: Db, input: SceneInput & { readonly said?: string | null }): Promise<string> {
  const { scene } = await load(db, input);
  const said = (input.said ?? '').replace(/\s+/g, ' ').trim().slice(0, 280);
  const f = scene.facts;
  const parts = [
    `Situation ${scriptOf(scene).id}.`,
    scene.deal ? dealInWords(scene.deal) : null,
    said ? `They told Bhai: “${said}”.` : null,
    f?.member ? `Completed deals: ${f.member.completed}. Open deals: ${f.member.openTrades.length}.` : null,
    !scene.deal && scene.brief ? `Bhai shows them: ${scene.brief.title}.` : null,
  ];
  return parts.filter(Boolean).join(' ').slice(0, 800);
}

// The same conversation for a channel with no buttons ------------------------------------------------------------------

export interface AskInput {
  readonly userId: string | null;
  readonly channel: 'APP' | 'TELEGRAM';
  readonly telegramChatId?: string | null;
  readonly text: string;
  readonly deal?: DealFacts | null;
  readonly waiting?: DealWaiting | null;
  readonly dealOf?: SayInput['dealOf'];
}

export interface AskResult {
  readonly answer: string;
  readonly action: RobotAction | null;
  readonly source: 'RULE' | 'AI' | 'CASE';
  readonly intent: string;
  readonly caseRef: string | null;
}

/**
 * One question, one answer in plain words with at most one link — how the bot's chat talks to Bhai. The same
 * conversation as the app's, said flat: his lines and figures as sentences, his first link as the button.
 */
export async function askRobot(db: Db, deps: AskDeps, input: AskInput): Promise<AskResult> {
  const out = await converse(db, deps, { userId: input.userId, channel: input.channel, telegramChatId: input.telegramChatId ?? null, text: input.text, deal: input.deal ?? null, waiting: input.waiting ?? null, dealOf: input.dealOf });
  const link = out.beat.moves.find((m): m is Extract<Move, { kind: 'GO' }> => m.kind === 'GO') ?? null;
  let answer = beatText(out.beat);
  let caseRef = out.caseRef;
  // Where Bhai would offer "bring a person in" and there is no button to tap, he simply does it.
  const call = out.beat.moves.find((m): m is Extract<Move, { kind: 'DO' }> => m.kind === 'DO' && (m.act.type === 'ASK_PERSON' || m.act.type === 'CALL_PERSON'));
  if (call && input.userId && !caseRef && (call.act.type === 'ASK_PERSON' || call.act.type === 'CALL_PERSON')) {
    const passed = await askPerson(db, { userId: input.userId, channel: input.channel, telegramChatId: input.telegramChatId ?? null, deal: input.deal ?? null, waiting: input.waiting ?? null, dealOf: input.dealOf, note: call.act.note || input.text });
    caseRef = passed.caseRef;
    answer = `${answer} I have passed it to a person at INRP2P (${passed.caseRef}).`;
  }
  return { answer, action: link ? { label: link.label, href: link.href } : null, source: caseRef && !out.caseRef ? 'CASE' : out.source, intent: beatLabel(out.beat.id), caseRef };
}
