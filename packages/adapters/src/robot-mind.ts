import type Anthropic from '@anthropic-ai/sdk';

/**
 * The robot's model (ADR 0034 §2.8): asked only when no rule answers a person's question, and only with what the robot
 * already knows about that person in words — never an account number, an address, a key or another person. It returns
 * an answer and whether a person at INRP2P should take the question; the robot checks the answer again before anyone
 * reads it (every figure must be one it gave the model), so a model that invents a rate is simply not heard.
 *
 * Off unless configured: `ANTHROPIC_API_KEY` (the SDK's own variable) and the owner switching answers to `AI`. The model
 * is `ROBOT_AI_MODEL` (default `claude-opus-5-5`, at low effort; `claude-haiku-5-5` costs about a fortieth as much).
 *
 * Who he is when he speaks — his character, and the rules he keeps — comes with the question (`persona`), from where
 * his voice is defined; this file only carries it to the model.
 */
export interface MindQuestion {
  /** The product's facts the model may use: what INRP2P is and how it works, in plain words. */
  readonly handbook: string;
  /** What the robot knows about the person asking, in words. */
  readonly facts: string;
  readonly question: string;
  /**
   * The lines a person in this spot is known to say (ADR 0041), each with the id of the answer the product already has
   * for it. When the question means one of them, the model only names it (`pick`) and the product answers with its own
   * words and figures of record.
   */
  readonly lines?: readonly { readonly id: string; readonly say: string }[];
  /** The exchange just before this one, so "and if they don't?" is understood. */
  readonly before?: { readonly said: string; readonly heard: string } | null;
  /** The one or two exchanges before that, oldest first: a conversation, not a row of unrelated questions. */
  readonly earlier?: readonly { readonly said: string; readonly heard: string }[];
  /**
   * Who is answering and how he sounds: his character and the rules he keeps, written where his voice is defined
   * (`@inrp2p/robot` `PERSONA`). The adapter's own text is used when none is given.
   */
  readonly persona?: string;
}

export interface MindAnswer {
  readonly answer: string;
  /** The model judged that a person should answer this (a decision, an exception, something it does not know). */
  readonly handoff: boolean;
  /** A short label of what was asked, in capitals: `FEES`, `KYC`, `LIMITS`. */
  readonly intent: string;
  /** The id of the known line the question means; null when it means none of them. */
  readonly pick: string | null;
  /** How he feels saying it — it shows on his face: glad, on guard, or calm. */
  readonly tone?: 'calm' | 'happy' | 'guard';
}

export interface RobotMind {
  readonly model: string;
  answer(q: MindQuestion): Promise<MindAnswer>;
}

export class RobotMindError extends Error {
  readonly code: 'REFUSED' | 'TRUNCATED' | 'BAD_OUTPUT' | 'UNAVAILABLE';
  constructor(code: RobotMindError['code'], message?: string) {
    super(message ?? code);
    this.name = 'RobotMindError';
    this.code = code;
  }
}

/** Used only when the caller gives no persona of its own: the rules without the character. */
const SYSTEM = `You are Bhai, the robot of INRP2P, a USDT ↔ INR P2P exchange in India. You answer one person's question in the app or on Telegram, warmly and briefly, in the language they wrote in.
Use only the HANDBOOK and the PERSON facts for anything about the product or the person; never state a figure that is not written there, and say so plainly when you do not know. Never decide a dispute, never ask for a secret, never name another client or trader.
LINES, when given, are things a person in this spot is known to say, each with an id: if the question means one of them, set pick to that id and leave answer empty; otherwise pick is an empty string. tone is "happy", "guard" or "calm". handoff is true only when the person needs a human being now. intent is one or two words in capitals.`;

const SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    handoff: { type: 'boolean' },
    intent: { type: 'string' },
    pick: { type: 'string' },
    tone: { type: 'string', enum: ['calm', 'happy', 'guard'] },
  },
  required: ['answer', 'handoff', 'intent', 'pick', 'tone'],
  additionalProperties: false,
} as const;

/** The one user turn: who is asking, what was just said, the lines the product can answer by itself, the question. */
function userTurn(q: MindQuestion): string {
  const parts = [`PERSON\n${q.facts}`];
  const turns = [...(q.earlier ?? []), ...(q.before ? [q.before] : [])];
  if (turns.length > 0) parts.push(`JUST BEFORE\n${turns.map((t) => `The person said: ${t.said}\nBhai answered: ${t.heard}`).join('\n')}`);
  if (q.lines && q.lines.length > 0) parts.push(`LINES\n${q.lines.map((l) => `${l.id}: ${l.say}`).join('\n')}`);
  parts.push(`QUESTION\n${q.question}`);
  return parts.join('\n\n');
}

export class AnthropicRobotMind implements RobotMind {
  readonly model: string;
  readonly #apiKey: string | undefined;
  readonly #timeoutMs: number;
  #sdk: Promise<{ readonly client: Anthropic; readonly APIError: typeof Anthropic.APIError }> | null = null;

  constructor(opts: { model?: string; apiKey?: string; timeoutMs?: number } = {}) {
    this.model = opts.model ?? 'claude-opus-5-5';
    this.#apiKey = opts.apiKey;
    // A person is waiting on the other side: a slow answer is worse than a hand-off, so the wait is short.
    this.#timeoutMs = opts.timeoutMs ?? 20_000;
  }

  /**
   * The SDK, loaded with the first question rather than with this module. Every process that imports the adapters
   * loads this file — the web app's proxy and every page among them — and the SDK alone took a sixth of a second to
   * load on a fast machine, paid on every cold start for the few requests that ever ask the model anything.
   */
  #connect(): Promise<{ readonly client: Anthropic; readonly APIError: typeof Anthropic.APIError }> {
    if (this.#sdk) return this.#sdk;
    const sdk = import('@anthropic-ai/sdk').then(({ default: Sdk }) => ({
      client: new Sdk({ ...(this.#apiKey ? { apiKey: this.#apiKey } : {}), timeout: this.#timeoutMs, maxRetries: 1 }),
      APIError: Sdk.APIError,
    }));
    // A load that failed is tried again with the next question, never kept as the answer to every question after it.
    sdk.catch(() => {
      if (this.#sdk === sdk) this.#sdk = null;
    });
    this.#sdk = sdk;
    return sdk;
  }

  async answer(q: MindQuestion): Promise<MindAnswer> {
    let response: Anthropic.Beta.BetaMessage;
    let APIError: typeof Anthropic.APIError | undefined;
    try {
      const sdk = await this.#connect();
      APIError = sdk.APIError;
      response = await sdk.client.beta.messages.create({
        model: this.model,
        // Room for the model's own thinking as well as the few sentences it says: thinking is on by default on the
        // current models and counts towards this cap, and a cap sized for the answer alone cuts the answer off.
        max_tokens: 4000,
        // A model that declines is replaced by one the API chooses for that kind of refusal, in the same call. The
        // Haiku line has no such fallback: a decline there simply goes to a person.
        ...(this.model.startsWith('claude-haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        system: [{ type: 'text', text: q.persona ?? SYSTEM }, { type: 'text', text: `HANDBOOK\n${q.handbook}`, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: userTurn(q) }],
      });
    } catch (e) {
      if (APIError && e instanceof APIError) throw new RobotMindError('UNAVAILABLE', `${e.status ?? 'network'}: ${e.message.slice(0, 120)}`);
      throw new RobotMindError('UNAVAILABLE', e instanceof Error ? e.message.slice(0, 120) : 'unknown');
    }
    if (response.stop_reason === 'refusal') throw new RobotMindError('REFUSED', response.stop_details?.category ?? undefined);
    if (response.stop_reason === 'max_tokens') throw new RobotMindError('TRUNCATED');
    const text = response.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new RobotMindError('BAD_OUTPUT', 'not JSON');
    }
    const o = parsed as Record<string, unknown>;
    if (typeof o.answer !== 'string' || typeof o.handoff !== 'boolean' || typeof o.intent !== 'string') throw new RobotMindError('BAD_OUTPUT', 'wrong shape');
    return { answer: o.answer, handoff: o.handoff, intent: o.intent, pick: typeof o.pick === 'string' && o.pick.trim() ? o.pick.trim() : null, tone: o.tone === 'happy' || o.tone === 'guard' ? o.tone : 'calm' };
  }
}

/** A mind for tests: answers from a function, records what it was asked. */
export class FakeRobotMind implements RobotMind {
  readonly model = 'fake';
  readonly asked: MindQuestion[] = [];
  private readonly reply: (q: MindQuestion) => (Omit<MindAnswer, 'pick'> & { pick?: string | null }) | Error;
  constructor(reply: (q: MindQuestion) => (Omit<MindAnswer, 'pick'> & { pick?: string | null }) | Error) {
    this.reply = reply;
  }
  async answer(q: MindQuestion): Promise<MindAnswer> {
    this.asked.push(q);
    const r = this.reply(q);
    if (r instanceof Error) throw r;
    return { ...r, pick: r.pick ?? null };
  }
}

/** The model, when the environment configures one; null otherwise — the robot then answers by its rules alone. */
export function robotMindFromEnv(env: Record<string, string | undefined> = process.env): RobotMind | null {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) return null;
  const model = env.ROBOT_AI_MODEL?.trim();
  return new AnthropicRobotMind({ apiKey: key, ...(model ? { model } : {}) });
}
