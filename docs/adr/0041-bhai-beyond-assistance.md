# ADR 0041 — Bhai beyond assistance: a dialogue that closes the question

Status: **Proposed** — owner's brief of 2026-12-01 ("BHAI — Beyond Assistance": rethink Bhai and support through him;
maximum real use with minimum interaction; no template AI interface; maximum autonomy at minimum cost; keep access to a
person and the protected dispute procedure; financial invariants, privacy and the person's authority untouched).
**No migration**, schema stays 61. Nothing of a deal, its escrow, the ledger, pricing, a dispute's decision or a payment
changes: Bhai reads more, says it better, and does a few things a person could already do for themselves.

## 1. Context — what Bhai was, and where it stopped

ADR 0034 gave INRP2P a robot at the front line: a journey computed from the record, playbooks, a brief in the masthead,
a line of dialogue on every stage, and "Ask" — a question box over sixteen intents matched by regular expression.
Looking at it as the person who needs it most — someone with money in the middle of a deal — five things stopped it:

1. **He answered questions, not situations.** "I paid, why is nothing happening?" got the same paragraph at every step
   of every deal. He was told the person's *stage* (`IN_DEAL`) and never the deal: not its step, whose move it is, the
   clock, the rail, what TRON shows, whether INRP2P already has it.
2. **He could do nothing.** Every answer ended in "open the deal". Asked for a person on a deal, he opened a desk
   question about it — while the deal's own chat had a separate "Support" button that did the right thing.
3. **Support was four doors.** Ask Bhai (a desk question), "Support" in a deal's chat (INRP2P joins it), "It hasn't
   arrived" (a dispute), and a `mailto:`. The person had to know which, at the moment they were least able to.
4. **The interface was a chatbot's.** A sheet with a status card, a memory list, four fixed FAQ chips ("Is it safe?"
   on a deal where the buyer's bank shows another name), a transcript, and a consent form.
5. **A closed deal was a closed door.** The costliest mistake in P2P — paying into a deal that has just closed — met a
   page that said "Cancelled" and offered "Same again".

What the world's better support does, in one line each: it measures *resolution*, not deflection; it runs *procedures*
that take actions, not articles; help starts *from the transaction*, not from a category tree; and a person stays
visibly reachable, because the one widely reported attempt to hide them was reversed for quality.

## 2. Decision

### 2.1 The scene: he knows before he is asked
`Scene` (`@inrp2p/robot`, `scene.ts`) is what Bhai looks at: the person's facts and journey (ADR 0034), the exchange,
and — new — **the deal in front of them, exactly as they live it** (`DealFacts`): their seat (client or trader), role
(buyer or seller), the step, whose move, the clock, the rail, when the buyer said it paid, final minutes, late receipt,
a dispute, a hold, whether a person of INRP2P is in the chat, what TRON shows of the seller's USDT, what is going back,
and why a closed deal closed.

The robot module still cannot import settlement, trades, the ledger or the chain (its lint boundary is unchanged). The
web app — which already reads the deal for its page — maps the page's own projection (`portalTrade`,
`traderOrderDetail`) to `DealFacts` and hands it in (`server/robot.ts`). So Bhai knows exactly what that person's page
may show and nothing else: never the payee's account (the client projection is read without the field protector),
never the other side's words, never another client.

Which deal: the one whose page the person is on; else the one that waits on them; else — when nothing more pressing
(a price to accept, a search) — their open deal. In the bot's chat there is no page, and the same rule picks it.

### 2.2 The dialogue: a script per situation, not a chat
`dialogue.ts` is a catalogue of **scripts**, one per situation (a buyer waiting for the escrow, paying, waiting for the
seller, in a dispute, on a closed deal; a seller sending, guarding, asked "did it arrive?", being refunded; a deal on
hold; a price to accept; a search; a step on the way in; rest). A script is what Bhai says first and the lines a person
in *exactly that spot* says back — in their own voice, the first person — each with what he then says and does:

| The person says | Bhai |
|---|---|
| "I've paid — what now?" (buyer, paying) | Enter the bank reference: until then nobody knows, and the clock runs. → the deal |
| "My bank shows a different name" | Stop — don't send it. Report the name; the deal moves to the seller's bank account. |
| "I paid — why is nothing happening?" | Filed. The seller has until 13:57 IST; then INRP2P steps in by itself. Nothing is cancelled. |
| "They ask me to release first" (seller) | Never. That is the scam. |
| "It came from a different name" | Don't treat it as paid: enter the name your bank shows; INRP2P checks; the escrow stays locked. |
| "I paid, and it got cancelled" | Don't pay again. → a person, in one tap, with the story already told |
| "Why is there no price yet?" (waiting) | Traders online take about 800 USDT now — less than you asked. → a price for 800 |

A reply ends in the worry settled: a **fact of record** (a clock, an amount, where the USDT is), a **move** (§2.4), or
a **person** (§2.5). Pure functions over the scene; every figure is one of record (unit-tested across every step, both
roles, both seats); a line is short enough to read at a glance. Not a transcript: one exchange is on screen at a time.

What Bhai never says: how a dispute *will* be decided (only how INRP2P decides one), a figure that is not of record, a
request for a secret, a way off the platform.

### 2.3 Hearing: rules, then a model that listens before it speaks
A typed sentence is matched, in this order:

1. **The situation's own lines**, by rule — English and the Hinglish people type ("maine paise bhej diye", "naam alag
   aa raha hai"). The same words mean different things at different steps ("I paid" before the escrow is an alarm; while
   paying it is "enter the reference"; on a closed deal it is "a person, now"), which is why hearing is the script's.
2. **The general questions** of ADR 0034 (rate, fees, safety, how to sell or buy, limits, trader, account).
3. **The model**, only when the owner switched answers to `AI` and today's limit is not spent — and first as a
   *listener*: it is given the situation's lines and asked whether the question means one of them (`pick`). If it
   does, the answer is still the product's own words and figures. Only a question outside them is answered in the
   model's words, checked as before (every figure must be one it was given).
4. ~~**A person**, with what Bhai knew.~~ **He says he does not know** — see the addendum below (2026-12-01): a
   question reaches a person when the person asks for one or taps the move that offers one, never by itself.

So the default costs nothing per question, and with the model on a question costs one short call whose usual output is
an id. The model never acts, never sees an account number, and what it says with a figure is still checked.

### 2.4 Hands: the person's own commands, and no others
A beat may offer moves. `GO` leads to a page, often with its terms filled in. `DO` runs one of **the person's own
commands** in their session, exactly as its own button would — the command authorizes itself, and the act is only a
request the server checks again:

| Act | Command | Money? |
|---|---|---|
| Bring a person into this deal's chat | `deal_chat.call_support` / `trader_order.call_support` | no |
| Ask a person (no deal) | a desk question (`robot_case`) | no |
| Stop looking | `request.withdraw` — the person's own open request | nothing is committed |
| What he may send me | `robot.consent` | no |
| Not now | `robot.snooze` | no |

**Never from the dialogue:** paying, saying "I paid", confirming a receipt, opening or answering a dispute, accepting
or rejecting a price. Those stay on the deal's and the Exchange's own controls, where the dialogue *leads* (unit-tested:
no script offers any other act). Widening this list is a decision for the owner, not a refactor.

### 2.5 One door to a person
Every beat carries the door, always visible at the foot of the conversation, one tap:

- **On a deal whose chat is open** — INRP2P joins that chat (the existing `P2P_SUPPORT` case; the deal's clock keeps
  running; only a dispute stops the escrow). The chat — which the other side reads — gets the situation in one plain
  line. What the person told Bhai in their own words, and what he knows of the deal, go to the desk's case alone
  (`details.bhai`, written by the server): the person at INRP2P opens it knowing the step, the clock, the rail and the
  claim. Nobody explains twice.
- **Elsewhere** — the desk's question queue (`robot_case`, one open per person), with the scene and the deal's
  reference in its context.
- When someone already has it, the door says so instead.

The separate "Support" button and its form are gone from the deal's chat: **Help** there, and on the phone's deal bar,
opens Bhai on that deal. The protected procedure is unchanged: only the payee opens a dispute, on the deal's own
control; INRP2P decides it from the banks' records; Bhai explains the rule and what evidence helps, and never more.

### 2.6 The interface: a line of dialogue, as in a game
*Since D-47 the conversation is a slip at his window (`(client)/robot/TalkSheet.tsx`); its rules are the ones below.*

`BhaiDialogue` replaces the panel. A close-up of the stage: the mark's orange, Bhai himself (his real figure, the word
of the moment in LEDs on his visor), his line in the stage's white bubble under his name tab; figures of record on his
black glass, a clock that runs; then the person's own lines as rows; a box for their own words; the door.

Removed: the status card, the "I remember" list, the fixed FAQ chips, the transcript, the consent form (what he may
send is now a line of the conversation, "Change what you send me", and three moves). `/robot` is the same conversation
with room. On a closed deal a buyer's stage now says "Deal closed. Don't pay for it. Paid already? Tell me." (first "Tap Ask";
the tab's button became the box under his words — see `docs/ROBOT_BEHAVIOUR.md`, "The way in").

### 2.7 Telegram
The bot answers through the same conversation (`askRobot` → `converse`), now about the person's own deal first. With no
buttons to tap, where Bhai would offer "bring a person in" he simply does it (a desk question, with the deal).

## 3. Consequences

- A person in trouble on a deal says one line — or taps one — and gets what is true of *their* deal and the one thing
  to do; a person at INRP2P is one tap away, already briefed.
- The desk reads cases that say what happened. Fewer questions reach it that the record could answer.
- Cost: no model call by default. Per question: the reads the deal's own page makes. With the model on: one short call
  for sentences no rule heard.
- No migration and no new table: a beat's name is logged as the exchange's intent (`robot_exchange.intent`), so the
  desk's "what people ask" now shows situations (`DEAL_PAY_BUYER_PAID`), not sixteen buckets.
- Not done here, on purpose: a client-side cancel of a deal (none exists), any dialogue act that moves money (§2.4),
  the trader's seat on a hold (`hold` is not in the trader's projection: TD-53), Hindi script input (Devanagari is
  heard only by the model).
- **To release:** web only; no migration, no worker change required (the worker's copy of the module is untouched in
  behaviour: sweeps and deliveries do not use the dialogue). The model stays as the owner set it.

## Addendum (2026-12-01, the same day): he is somebody, and a person is the asker's call

The owner, after a day of it in production: "he is dull — he drops almost every request on a human, or answers like an
unfriendly machine, with no character and no emotion." Both were as written, not broken:

- step 4 above sent every question no rule heard to the desk — "who are you" and "how are you" included;
- the model was told "if the facts do not contain the answer, say you do not know and set handoff to true", and that
  hand-off opened a case; small talk was not allowed for at all;
- his character, for the model, was one line: "plain words, at most four short sentences".

What changed (`packages/robot/src/voice.ts`, `converse.ts`, `answer.ts`; the adapter carries the persona):

1. **A character, written once** (`PERSONA`, and `docs/ROBOT_BEHAVIOUR.md` "Who Bhai is"): the elder brother in the
   middle of a deal — warm, quick, sure of himself, protective; he feels and says so in a few words; a word of Hinglish
   where it is natural. The same text is the model's instructions, with the rules it keeps (never a figure that is not
   of record, never a decision, never a secret).
2. **What people say to somebody is answered as himself**, by rule and at no cost: who he is, how he is, what this
   place is, a joke, an insult, thanks, praise, a goodbye, "which language", "I don't get it" (he says where things
   stand again, simply). The general answers say the same facts in his voice.
3. **More is heard**: the network, documents (what the product itself says: no paperwork to start, accounts in your own
   name), "is this a scam?" from someone with no deal (a question about the place — answered — not a payment gone
   wrong), cost in the words people use, a hello that is only a hello.
4. **Not knowing is said, not passed on.** With no rule and no model — or a model that could not be asked, or whose
   answer carried a figure it was not given — he says he does not know, in his own words, says what he can help with,
   and a person is one tap away (in the bot's chat: the word "person"). No case is opened behind the asker's back.
5. **A person comes when asked for**: the word, the door at the foot of the conversation, or the move beside his
   answer. "Person" said right after a question he could not answer carries that question to the desk with it. Where the
   model judges a human is needed now (`handoff`), its answer stands and the move is offered beside it — in the bot's
   chat, where there is nothing to tap, the move is made.
6. **The model**: the persona above; a `tone` it chooses (glad / on guard / calm) that shows on his face; the last
   three exchanges for context; more room to answer (`max_tokens` 4,000 — thinking is on by default on the current
   models and counts towards the cap). The request shape is otherwise the same. The desk's "Check the model" now sends
   the same persona and handbook a real question does.

Unchanged: he moves no money and decides nothing (§2.4); every figure he says is of record; a deal's own scripts —
where a wrong word costs money — keep their words.

Consequences: the desk's queue holds questions people chose to send, not small talk. With the model off he is good
company and honest about what he does not know; with it on he answers in the person's language. Not verified here: a
real call to the model with the new instructions (the fake stands in for it in tests) — "Check the model" on the desk is
that check.
