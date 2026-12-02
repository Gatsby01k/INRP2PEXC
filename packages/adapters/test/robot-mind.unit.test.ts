import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The model's client is loaded with the first question, not with the adapters: every process that imports this package
 * — the web app's proxy and every page — would otherwise load the SDK on each cold start (ADR 0021 §7). The fake below
 * stands in for the SDK and counts how often it is built.
 */
const sdk = vi.hoisted(() => {
  class APIError extends Error {
    readonly status: number | undefined;
    constructor(status: number | undefined, message: string) {
      super(message);
      this.status = status;
    }
  }
  const state = {
    built: 0,
    reply: (): unknown => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ answer: 'Hello', handoff: false, intent: 'greeting', tone: 'happy' }) }] }),
  };
  class FakeAnthropic {
    static APIError = APIError;
    readonly beta = { messages: { create: async () => state.reply() } };
    constructor() {
      state.built += 1;
    }
  }
  return { state, APIError, FakeAnthropic };
});

vi.mock('@anthropic-ai/sdk', () => ({ default: sdk.FakeAnthropic }));

const { AnthropicRobotMind, RobotMindError, robotMindFromEnv } = await import('../src/robot-mind.ts');

const QUESTION = { handbook: 'INRP2P', facts: 'none', question: 'hi' };

afterEach(() => {
  sdk.state.built = 0;
});

describe('the robot\'s model', () => {
  it('builds no client until it is asked something, then one for every question after', async () => {
    const mind = robotMindFromEnv({ ANTHROPIC_API_KEY: 'test-key' });
    expect(mind).toBeInstanceOf(AnthropicRobotMind);
    expect(sdk.state.built).toBe(0);
    await expect(mind!.answer(QUESTION)).resolves.toEqual({ answer: 'Hello', handoff: false, intent: 'greeting', pick: null, tone: 'happy' });
    await mind!.answer(QUESTION);
    expect(sdk.state.built).toBe(1);
  });

  it('says the model is unavailable when the API answers with an error', async () => {
    const mind = new AnthropicRobotMind({ apiKey: 'test-key' });
    const reply = sdk.state.reply;
    sdk.state.reply = () => {
      throw new sdk.APIError(529, 'Overloaded');
    };
    try {
      const failure = await mind.answer(QUESTION).catch((e: unknown) => e);
      expect(failure).toBeInstanceOf(RobotMindError);
      expect((failure as InstanceType<typeof RobotMindError>).code).toBe('UNAVAILABLE');
      expect((failure as Error).message).toContain('529');
    } finally {
      sdk.state.reply = reply;
    }
  });

  it('is off without a key', () => {
    expect(robotMindFromEnv({})).toBeNull();
    expect(sdk.state.built).toBe(0);
  });
});
