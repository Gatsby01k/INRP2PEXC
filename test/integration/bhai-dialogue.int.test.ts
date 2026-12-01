import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Money } from '@inrp2p/kernel';
import { runAs } from '@inrp2p/identity/testing';
import { FakeRobotMind } from '@inrp2p/adapters';
import { addUpiId } from '@inrp2p/clients';
import { portalTrade } from '../../packages/portal/src/index.ts';
import { type DealFacts, askRobot, converse, currentRobotPolicy, openConversation, sceneBrief, setRobotPolicy } from '@inrp2p/robot';
import { callClientSupport, claimIncomingFiat, deskDealChat } from '@inrp2p/settlement';
import { configureTraderProgram } from '@inrp2p/trader-core';
import { orderDeliveryAddress, traderOrderDetail } from '@inrp2p/traders';
import { clientDealFacts, traderDealFacts } from '../../apps/web/src/server/deal-facts.ts';
import { confirmOnChain, sendUsdt, utr } from './traders-world.ts';
import { type RailsWorld, createRailsWorld, railsTrade, railsTrader } from './rails-world.ts';

/**
 * Bhai beyond assistance (ADR 0041), end to end on a real database and a real P2P deal: what he knows of the deal is
 * what the deal's own page knows; what he says follows the deal step by step, for the buyer and for the seller; a
 * typed sentence in Hinglish is heard as the situation's own line; a person is brought in with the story told to the
 * desk and only a plain line to the chat; and none of it moves the deal by a rupee.
 */
let w: RailsWorld;
let seller: Awaited<ReturnType<typeof railsTrader>>;

const deps = (mind: FakeRobotMind | null = null) => ({ mind, deskEmail: 'desk@inrp2p.test' });
const refOf = async (tradeId: string) => (await w.app.selectFrom('trade').select('ref').where('id', '=', tradeId).executeTakeFirstOrThrow()).ref;
const stateOf = async (tradeId: string) => w.app.selectFrom('trade').select(['lifecycle_state', 'hold']).where('id', '=', tradeId).executeTakeFirstOrThrow();
const legsOf = async (tradeId: string) => w.app.selectFrom('settlement_leg').select(['side', 'status']).where('trade_id', '=', tradeId).orderBy('created_at').execute();

/** The deal as the client's page reads it — with no protector: Bhai never needs the account a buyer pays into. */
const clientSees = async (tradeRef: string): Promise<DealFacts> => clientDealFacts(await portalTrade(w.app, w.clientId, tradeRef))!;
const traderSees = async (orderRef: string): Promise<DealFacts> => traderDealFacts(await traderOrderDetail(w.app, seller.admin.userId, orderRef, w.traderDeps.protector))!;

/** A client's BUY whose trader's USDT is final in escrow: the client's move. */
async function fundedBuy(amount = '700') {
  const trade = await railsTrade(w, seller, { direction: 'BUY_USDT', amount, clientRate: '106.500000', plannedClientRate: '106.500000' });
  const order = await w.app.selectFrom('trader_order').select('base_minor').where('id', '=', trade.orderId).executeTakeFirstOrThrow();
  const { address } = await runAs(w.app, orderDeliveryAddress(seller.admin.actor, w.traderDeps), seller.admin.ref, 'trader_order.delivery_address', { ref: trade.orderRef });
  await sendUsdt(w, seller.walletAddress, address, Money.ofMinor(order.base_minor, 'USDT').toDecimalString());
  await confirmOnChain(w);
  return { ...trade, tradeRef: await refOf(trade.tradeId) };
}

beforeAll(async () => {
  w = await createRailsWorld('bhai_dialogue');
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, riskPolicy: null, reason: 'P2P escrow' });
  seller = await railsTrader(w, 'USDT Seller', { sell: { capacity: '500000', rate: '105.20', min: '10', max: '200000' } }, '5000');
  await runAs(w.app, addUpiId(w.owner.actor), w.owner.ref, 'client_upi.add', { clientId: seller.clientId, vpa: 'usdt.seller.bhai@okaxis', holderName: 'USDT Seller LLP' });
});
afterAll(async () => w.close());

describe('a real deal, step by step', () => {
  it('each side hears its own side of the same deal, in the deal’s own figures — and saying so moves nothing', async () => {
    const t = await fundedBuy();
    const before = { state: await stateOf(t.tradeId), legs: await legsOf(t.tradeId) };

    // The buyer's move: the escrow is final, so it is safe to pay — the amount and the clock are the deal's own.
    const buyer = await clientSees(t.tradeRef);
    expect(buyer).toMatchObject({ ref: t.tradeRef, as: 'CLIENT', role: 'BUYER', step: 'PAY', turn: 'BUYER', usdt: '700.000000', inr: '74550.00', hold: false, support: 'NONE', chatOpen: true });
    const open = await openConversation(w.app, { userId: w.acceptor.userId, channel: 'APP', deal: buyer });
    expect(open).toMatchObject({ id: 'deal.pay.buyer', about: `Buying 700 USDT · ${t.tradeRef}`, lines: ['700 USDT is locked. Safe to pay now.', expect.stringContaining('₹74,550')] });
    expect(open.facts[0]).toMatchObject({ label: 'Pay by', until: buyer.dueBy });
    expect(open.person).toMatchObject({ kind: 'DEAL', state: 'NONE', act: { type: 'CALL_PERSON', deal: t.tradeRef, as: 'CLIENT' } });

    // The seller of the same deal, on its own order: its USDT is locked, and it is told to release nothing yet.
    const sells = await traderSees(t.orderRef);
    expect(sells).toMatchObject({ ref: t.orderRef, as: 'TRADER', role: 'SELLER', step: 'PAY', turn: 'BUYER' });
    // Its figure is its own order's — what it put into the escrow, which carries the deal's network line — never the client's.
    const order = await w.app.selectFrom('trader_order').select('base_minor').where('id', '=', t.orderId).executeTakeFirstOrThrow();
    expect(sells.usdt).toBe(Money.ofMinor(order.base_minor, 'USDT').toDecimalString());
    expect((await openConversation(w.app, { userId: seller.admin.userId, channel: 'APP', deal: sells })).lines[0]).toMatch(/^Your 70\d(\.\d+)? USDT is locked while the buyer pays\.$/);

    // The buyer's own words, in Hinglish, are heard as the situation's line — and kept as what was asked.
    const paid = await converse(w.app, deps(), { userId: w.acceptor.userId, channel: 'APP', deal: buyer, text: 'bhai maine paise bhej diye ab kya karu' });
    expect(paid).toMatchObject({ source: 'RULE', caseRef: null, beat: { id: 'deal.pay.buyer>paid', lines: ['Enter the bank reference (UTR) on the deal.', expect.any(String)] } });
    expect(await w.app.selectFrom('robot_exchange').select(['intent', 'source', 'question']).where('user_id', '=', w.acceptor.userId).orderBy('created_at', 'desc').limit(1).executeTakeFirstOrThrow())
      .toEqual({ intent: 'DEAL_PAY_BUYER_PAID', source: 'RULE', question: 'bhai maine paise bhej diye ab kya karu' });

    // Talking about a deal is not acting on it: its state and its payments are exactly as they were.
    expect({ state: await stateOf(t.tradeId), legs: await legsOf(t.tradeId) }).toEqual(before);

    // The buyer files its payment on the deal's own control; both sides' Bhai follows the deal there.
    await runAs(w.app, claimIncomingFiat(w.acceptor.actor), w.acceptor.ref, 'fiat_in.claim', { tradeRef: t.tradeRef, rail: 'UPI' as const, utr: utr(), fromBankAccountId: w.bankAccountId, payeeNameConfirmed: true });
    const waiting = await clientSees(t.tradeRef);
    expect(waiting).toMatchObject({ step: 'CONFIRM', turn: 'SELLER', rail: 'UPI', filedAt: expect.any(String) });
    expect((await openConversation(w.app, { userId: w.acceptor.userId, channel: 'APP', deal: waiting })).id).toBe('deal.confirm.buyer');
    const asked = await openConversation(w.app, { userId: seller.admin.userId, channel: 'APP', deal: await traderSees(t.orderRef) });
    expect(asked).toMatchObject({ id: 'deal.confirm.seller', lines: ['Check your bank app, not a screenshot.', expect.stringContaining('₹74,550')] });
    // A line from the step before no longer applies: he says what is true now instead.
    expect((await converse(w.app, deps(), { userId: w.acceptor.userId, channel: 'APP', deal: waiting, reply: 'name' })).beat.id).toBe('deal.confirm.buyer');
  });

  it('with no deal in front of him he finds the one that matters, through the reader he is given', async () => {
    const t = await fundedBuy('300');
    await runAs(w.app, claimIncomingFiat(w.acceptor.actor), w.acceptor.ref, 'fiat_in.claim', { tradeRef: t.tradeRef, rail: 'UPI' as const, utr: utr(), fromBankAccountId: w.bankAccountId, payeeNameConfirmed: true });
    const asked: string[] = [];
    const beat = await openConversation(w.app, { userId: w.acceptor.userId, channel: 'APP', dealOf: async (ref) => (asked.push(ref), clientSees(ref)) });
    // The client's latest open deal, by its own reference — and what he says is that deal's.
    expect(asked).toEqual([t.tradeRef]);
    expect(beat).toMatchObject({ id: 'deal.confirm.buyer', about: `Buying 300 USDT · ${t.tradeRef}` });

    // A question typed on a page opens the conversation with no hello before it: the answer names the deal he spoke
    // of, and the conversation then stays on it — every next line reads that one deal, and looks for no other.
    const first = await converse(w.app, deps(), { userId: w.acceptor.userId, channel: 'APP', dealOf: async (ref) => clientSees(ref), text: 'is it safe' });
    expect(first.deal).toEqual({ ref: t.tradeRef, as: 'CLIENT' });
    expect(first.beat.about).toBe(`Buying 300 USDT · ${t.tradeRef}`);
    const looked: string[] = [];
    const next = await converse(w.app, deps(), { userId: w.acceptor.userId, channel: 'APP', deal: await clientSees(first.deal!.ref), dealOf: async (ref) => (looked.push(ref), null), text: 'paise nahi aaye abhi tak' });
    expect(next.deal).toEqual(first.deal);
    expect(looked).toEqual([]);
    // Somebody with no account behind the chat has no deal to stay on.
    const stranger = await converse(w.app, deps(), { userId: null, channel: 'TELEGRAM', telegramChatId: '70001', text: 'is it safe' });
    expect(stranger.deal).toBeNull();
  });
});

describe('a person', () => {
  it('asked for on a deal: one tap away — nothing is opened behind the person’s back', async () => {
    const t = await fundedBuy('250');
    const deal = await clientSees(t.tradeRef);
    const cases = async () => Number((await w.app.selectFrom('robot_case').select((eb) => eb.fn.countAll<string>().as('n')).where('user_id', '=', w.acceptor.userId).executeTakeFirstOrThrow()).n);
    const before = await cases();
    const out = await converse(w.app, deps(), { userId: w.acceptor.userId, channel: 'APP', deal, text: 'i want to talk to a real person' });
    expect(out).toMatchObject({ source: 'RULE', caseRef: null, beat: { id: 'human', moves: [{ kind: 'DO', label: 'Bring a person in', act: { type: 'CALL_PERSON', deal: t.tradeRef, as: 'CLIENT' } }] } });
    expect(await cases()).toBe(before);
    expect(await w.app.selectFrom('exception_case').select('id').where('trade_id', '=', t.tradeId).execute()).toEqual([]);
  });

  it('brought in: the chat gets one plain line; the desk’s case gets what Bhai knew and what the person told him', async () => {
    const t = await fundedBuy('400');
    const deal = await clientSees(t.tradeRef);
    const brief = await sceneBrief(w.app, { userId: w.acceptor.userId, channel: 'APP', deal, said: 'gpay me naam alag aa raha hai, kya karu' });
    expect(brief).toContain('Situation deal.pay.buyer.');
    expect(brief).toContain(`${t.tradeRef}: they are the buyer of 400 USDT for ₹42,600; step PAY`);
    expect(brief).toContain('They told Bhai: “gpay me naam alag aa raha hai, kya karu”.');
    // Nothing of the seller's account, and nobody's name.
    expect(brief).not.toMatch(/okaxis|USDT Seller|\d{9,}/);

    const call = await runAs(w.app, callClientSupport(w.acceptor.actor, { brief }), w.acceptor.ref, 'deal_chat.call_support', { tradeRef: t.tradeRef, note: 'My bank shows a different name' });
    expect(call.called).toBe(true);
    const c = await w.app.selectFrom('exception_case').select(['type', 'severity', 'details']).where('trade_id', '=', t.tradeId).executeTakeFirstOrThrow();
    expect(c).toMatchObject({ type: 'P2P_SUPPORT', severity: 'WARNING', details: { side: 'CLIENT', role: 'buyer', note: 'My bank shows a different name', bhai: brief } });
    // The other side reads the chat: it sees the plain line, never the person's own words to Bhai or his brief.
    const chat = (await deskDealChat(w.app, t.tradeId))!;
    expect(chat.messages.map((m) => [m.kind, m.body])).toEqual([['SUPPORT_CALLED', 'My bank shows a different name']]);
    // A case, never a hold: the deal goes on.
    expect((await stateOf(t.tradeId)).hold).toBe(false);

    // The door then says someone has it, and offers nothing more to press.
    const after = await openConversation(w.app, { userId: w.acceptor.userId, channel: 'APP', deal: await clientSees(t.tradeRef) });
    expect(after.person).toMatchObject({ kind: 'DEAL', state: 'CALLED', act: null });
  });

  it('in the bot’s chat there is nothing to tap: where he would offer a person, he brings one — with the deal', async () => {
    const t = await fundedBuy('150');
    const deal = await clientSees(t.tradeRef);
    const out = await askRobot(w.app, deps(), { userId: w.acceptor.userId, channel: 'TELEGRAM', telegramChatId: '424242', deal, text: 'insaan se baat karni hai' });
    expect(out).toMatchObject({ source: 'CASE', intent: 'HUMAN', caseRef: expect.stringMatching(/^RC-/) });
    const c = await w.app.selectFrom('robot_case').select(['channel', 'context']).where('ref', '=', out.caseRef!).executeTakeFirstOrThrow();
    expect(c.channel).toBe('TELEGRAM');
    expect(c.context).toMatchObject({ scene: 'deal.pay.buyer', deal: t.tradeRef });
    expect((c.context as { facts: string }).facts).toMatch(new RegExp(`^The deal in front of them, ${t.tradeRef}: they are the buyer of 150 USDT`));
  });
});

describe('the model listens before it speaks', () => {
  it('a sentence no rule heard is matched to the situation’s own line — and the answer is still the product’s', async () => {
    const t = await fundedBuy('500');
    const deal = await clientSees(t.tradeRef);
    await runAs(w.app, setRobotPolicy(w.owner.actor), w.owner.ref, 'robot_policy.set', { expectedPolicyId: (await currentRobotPolicy(w.app)).id, reason: 'Bhai listens', answers: 'AI', aiDailyLimit: 5 });
    // Words a rule would never match; the model names the line, and invents an answer that is never read.
    const mind = new FakeRobotMind(() => ({ answer: 'You have 99 minutes, relax.', handoff: false, intent: 'TIME_LEFT', pick: 'time' }));
    const out = await converse(w.app, deps(mind), { userId: w.acceptor.userId, channel: 'APP', deal, text: 'office se nikal nahi paunga abhi, boss baitha hai' });
    expect(out).toMatchObject({ source: 'AI', beat: { id: 'deal.pay.buyer>time', lines: ['Then don’t pay at all.', expect.stringContaining('Never pay after it closes')] } });
    // What the model was given: the situation's lines by id, the deal in words — and no account, no name, no reference to pay.
    const given = mind.asked[0]!;
    expect(given.lines!.map((l) => l.id)).toEqual(expect.arrayContaining(['paid', 'name', 'failed', 'time', 'other']));
    expect(given.facts).toMatch(new RegExp(`^The deal in front of them, ${t.tradeRef}: they are the buyer of 500 USDT for ₹53,250; step PAY`));
    expect(given.facts).not.toMatch(/okaxis|USDT Seller|\d{9,}/);

    // A line that is not one of the situation's is not trusted: the answer is checked like any other — and this one invents a figure.
    const wrong = new FakeRobotMind(() => ({ answer: 'You have 99 minutes, relax.', handoff: false, intent: 'TIME_LEFT', pick: 'release_now' }));
    const passed = await converse(w.app, deps(wrong), { userId: w.acceptor.userId, channel: 'APP', deal, text: 'aur kitna ruku main yaar' });
    // Not said, and nobody sent for: he does not know, says so, and a person for this deal is one tap away.
    expect(passed).toMatchObject({ source: 'AI', caseRef: null, beat: { visor: 'HMM?', moves: [{ kind: 'DO', label: 'Bring a person in', act: { type: 'CALL_PERSON', deal: t.tradeRef, note: 'aur kitna ruku main yaar' } }] } });
    expect(passed.beat.lines.join(' ')).not.toContain('99');

    // A model that cannot be asked at all — a refused key, no credit, a timeout — is not an answer: he says he does not
    // know, exactly as with no model; none of today's limit is used, nobody is sent for, and the deployment is told why.
    const before = Number((await w.app.selectFrom('robot_exchange').select((eb) => eb.fn.countAll<string>().as('n')).where('source', '=', 'AI').executeTakeFirstOrThrow()).n);
    const casesOf = async () => (await w.app.selectFrom('robot_case').select('id').where('user_id', '=', w.acceptor.userId).execute()).length;
    const casesBefore = await casesOf();
    const heardOf: unknown[] = [];
    const down = new FakeRobotMind(() => Object.assign(new Error('401: invalid x-api-key'), { code: 'UNAVAILABLE' }));
    const fell = await converse(w.app, { mind: down, deskEmail: 'desk@inrp2p.test', onMindError: (e) => heardOf.push(e) }, { userId: w.acceptor.userId, channel: 'APP', deal, text: 'kya main kal subah pay kar sakta hu' });
    expect(fell).toMatchObject({ source: 'RULE', caseRef: null, beat: { id: 'OTHER', lines: [expect.stringMatching(/That one I don’t know|you’ve got me there|Not something I know yet/), expect.stringContaining('Want a human? One tap.')], moves: [{ kind: 'DO', label: 'Bring a person in' }] } });
    expect(await casesOf()).toBe(casesBefore);
    expect(heardOf).toHaveLength(1);
    expect((heardOf[0] as Error).message).toBe('401: invalid x-api-key');
    expect(Number((await w.app.selectFrom('robot_exchange').select((eb) => eb.fn.countAll<string>().as('n')).where('source', '=', 'AI').executeTakeFirstOrThrow()).n)).toBe(before);
    await runAs(w.app, setRobotPolicy(w.owner.actor), w.owner.ref, 'robot_policy.set', { expectedPolicyId: (await currentRobotPolicy(w.app)).id, reason: 'rules again', answers: 'RULES' });
  });
});
