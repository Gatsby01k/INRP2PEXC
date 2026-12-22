# The robot on the home page: behaviour design

> **Since D-47 Bhai is a rendered picture on every page**: no live figure, no visor director, no presence tracking. The
> moments below are how the live figure's engine (`behaviour.ts`) behaves when a page gives it a visitor to attend to; no
> page does now. The figure draws his pictures (`scripts/robot-*.ts`) and is held by its tests. What he says and when is
> as below; where it stands is his slip beside the window (`_window/BhaiSlip.tsx`), with the word of the moment on his
> visor and the box **Ask Bhai anything** under his line.

The robot is INRP2P's escrow with a face. On the home page it does one job: it pays attention to the visitor and
answers what they do, so the page feels attended to and the next step is obvious. It is never decoration that loops.
Each reaction below has a trigger the visitor caused, a purpose, and an end. The robot then goes back to rest.

Two channels, and they take turns, never at once:

- **The face**: eyes, lids, hearts, stars, blush, Z's, plus head, body, arms and antenna. This is where emotion shows.
- **The visor's words** (LED display, `director.ts`): amounts, ₹, SELL/BUY, `→`. This is where facts show. Words
  cover the eyes, so they wait while an emotion is on the face, and an emotion never plays under words.

## The moments

| When | What the robot does | Why |
| --- | --- | --- |
| The live robot arrives | The emblem sweeps, then it waves with `^ ^` eyes. Its visor says `HI!` | It shows the robot is alive and says hello |
| First press in the converter | A wave and a smile (from rest only) | It acknowledges that the visitor has started |
| Typing an amount | Eyes on the field, narrowed, a band of light reads each change. The amount echoes on the visor | It is reading their number |
| Amount settles, under 250K | It nods with pleased arches. Then the ₹ estimate runs across the visor | It confirms the amount, then gives the fact |
| 250K up to 1M | Round eyes with an `o` mouth, chin up, one hop, the antenna lit | It noticed a big deal |
| 1M and over | **Star eyes** that twinkle, two hops, the antenna flashes | A whale is welcome |
| Buy ⇄ Sell | A hop, a glance at the switch, `SELL` or `BUY` on the visor | It shows the new direction |
| Asks for a price with no amount | It shakes its head, looks concerned at the field, `?` | It points at what is missing |
| Pointer on the call to action | It leans in, smiling, with `→` on the visor | It nudges the click |
| …held there for about 2 seconds | The arrow gives way to **hearts** and a small bounce | The visitor is hesitating, so it shows affection |
| Presses the call to action | **Hearts beat, both arms up, a bounce** | It rewards the decision. The last thing seen is delight |
| Scrolls down past the robot | It **looks down after the visitor**, curious, leaning a little | "Read on, I'm following" |
| Comes back to the top after reading | **Welcome back**: `^ ^`, a hop, then a look at the amount field and `→` (`↓` on a phone) | It leads the returning reader to the converter |
| Returns to the tab after 6 s away | Two quick blinks to refocus, then a wave and a smile | It welcomes them back |
| Mouse leaves through the top of the window | **Puppy eyes**: wide, inner lids raised, a look up at where the mouse left | A soft "don't go" |
| …the mouse comes back | It smiles with relief | It is glad they stayed |
| Left alone for 16 s | Today's rate runs across the visor | Useful while they think |
| Left alone for 40 s | **It dozes off**: the lids droop, it nods once and catches itself, then the eyes close, Z's float up, and the antenna and ears dim | It is quietly waiting for them, with some charm |
| Any move while it sleeps | **Startled awake**: the eyes snap wide, a hop, a double blink, then `^ ^` and `HI!` | Coming back is rewarded |
| Taps or clicks the robot | **Giggles**: `^ ^` eyes with a blush, a jiggle, a little hop. Three taps in a row get hearts | Curiosity is rewarded. Never blocks a tap (the stage takes no pointer events) |
| Mouse rests on the robot's head | **Content**: closed happy eyes with a blush, the head leans into the pointer | It enjoys a pat |
| At rest (every 4.5 to 8.5 s, irregular) | A wink, reading the headline, a glance at the converter with a nod, a hop, or a wave | It stays alive without repeating on a beat |

Lower on the page the same robot appears as stills with LED visors. They keep their own stories (the deal's display,
the trader's margin). The closing robot answers the closing call to action the way the hero robot answers its own:
**hearts on its visor while the button is hovered or focused**, and `Your move →` otherwise.

## Rules

- **Reduced motion**: there is no live robot, no visor director and no presence tracking. The still image stays
  still. The closing visor swaps its words without motion.
- **A weak GPU, a phone with little memory, or a slow connection**: the still robot (`liveRobotAllowed`,
  `governor.ts`), unchanged. Its LED overlay carries the same moments in words: `♥ ♥` for the call to action,
  `Z Z` while asleep, `HI!` on waking.
- **Never blocks a tap**: the stage keeps `pointer-events: none`. Taps on the robot are read from the window,
  passively, and only when they land on the robot's own box.
- **No cost when nobody looks**: the robot does not draw off screen. Presence is a handful of passive listeners
  that store a timestamp. Nothing on the first screen fades in from opacity 0.
- **The workspace is unchanged**: its moods (`waiting`, `focused`, `ready`, `alert`, `success`, …) outrank everything
  here. The robot sleeps, gets poked and welcomes people back only on the home page (mood `none`).

## The robot in the workspace (ADR 0034)

Inside the workspace the same character is INRP2P's front line: a small head in the masthead on every page, its face on the
visor in LEDs. It never pops up and never speaks unasked; it makes a face and, when it has something new, lights its antenna.

| When | Its face | What it says when opened |
| --- | --- | --- |
| A deal waits on the person | wide eyes | "Your move: pay INR" — the deal, its time, one tap to it |
| A price waits for their yes | stars | "I found you a price — held until 14:32 IST" |
| It is searching for a trader | three dots, one after another | "Finding a trader for 2,000 USDT" — who is online, where it will tell them |
| A deal is moving without them | calm | "IX-… is moving — nothing needed from you" |
| A step on their way in | a glance towards the page | the step, why it matters now, one action; "Not now" rests it for a week |
| A trader is offline | a sleeping "z" | "You are offline" |
| Traded before, away a while (and asked to hear) | hearts | today's market against their last deal |
| Nothing pressing | calm, an irregular blink | today's market; what it remembers |
| The person did something on the page (a request sent, a price locked) | `^ ^` and one hop | — |
| Something on the page needs fixing | wide, a double blink | — |

Opened, it also says what it is doing for them meanwhile, what it remembers (its last message, their last deal, the desk's
answer to their question), takes a question, and lets them choose what it may send outside the app.

Rules: every motion is CSS on the eyes and antenna only; reduced motion stills them. No WebGL and no image: a few vector
shapes, drawn on the server, so the first paint never waits for it; its words arrive after the page (`/api/client/robot`).

### The robot at the client's side (addendum, 2026-11-28)

**Its name is Bhai** (owner's choice, 2026-11-28): Hinglish for "bro" — the one who has your back in a deal. Clients see
and address it by that name everywhere (the remark's tag, "Ask Bhai", the sheet and `/robot`, Telegram and email, the stop
link, the desk's nav); the code keeps `robot`.

The masthead head alone was not enough: a client had to find it. So the big robot on every stage now **speaks**, as a
character in a game does: a white line of dialogue beside him, his name on a black glass tab over its corner (the LED
on it flickers while he talks, amber when he warns, red when he says stop), the tail towards him, the words arriving one
after another. The first sentence is read at a glance (48 characters at most); a second, quieter one says why
(`_robot/speech.ts`, pure, unit-tested). Every figure is one of record. On a white card his small face speaks instead.
The stage's own facts and stops carry the record; there is no log.

| Where | What it says |
| --- | --- |
| Exchange, first visit | "Hi, I'm Bhai — your INRP2P robot." · one firm price · the USDT stays locked till the rupees land — once per browser |
| Exchange, traded before | "Last time: sold 1,000 USDT at ₹96.40." · "Market today: ₹97.10." — **Same again** prefills the form |
| Being priced / waiting | what he is doing about it, when the price lands, where he will ping them |
| A firm quote (desk only) | one firm price for the whole amount, held until HH:MM, nothing moves until they accept |
| Seller, escrow | it watches TRON for the exact amount; locked the moment it lands, released only on their word |
| Buyer, escrow | the seller is locking it — **don't pay anything yet** |
| Buyer, paying | the seller's USDT is locked, so it is safe to pay now |
| Seller, "Did ₹… arrive?" | **open your bank app** and find it from the buyer's own account — screenshots and SMS can be faked |
| Last five minutes of the client's own step | calmly: what to do if it is done, and what happens if it is not |
| Payer name not the buyer's (ADR 0030) | what that means and that the escrow stays locked — never what INRP2P decides |
| A phone, WhatsApp, Telegram, an email or a handle in the deal chat | keep it here: off INRP2P the escrow cannot protect you — under the other side's message, or over the person's own draft |
| "Cancel" in the deal chat | if money moved, don't — tap Support while the escrow stays locked |
| Done / closed | thanks, the receipt, **Same again** |
| Bank & wallets · Account · Open account | what they can do with what they added and the one thing to add next; where it messages them; what happens when the account opens |

Rules kept: no popups and nothing opens by itself; one remark at a time (it arrives again only when what it says
changes); no sound; never guilt, sirens or invented figures; never a word on a dispute's outcome or a release. On a
phone the firm quote is a decision against the clock, so the robot is quiet there. **Ask** on the name tab opens the masthead robot's conversation with the question box focused.

### Talking to Bhai (ADR 0041, 2026-12-01)

Opened — from his head in the masthead, the box under his words on a stage, himself on that stage, or **Help** on a
deal (see "The way in" below) — Bhai is a conversation,
the way a character in a game is spoken to. A close-up of the stage: the mark's orange, himself at its upper right with
the word of the moment in LEDs on his visor (`PAY`, `STOP`, `LOCK`, `SCAN`, `YOU` — four letters or so, as wide as the
glass), and his line in the stage's white bubble under his name tab. Under it, on paper: the lines a person in exactly
this spot says, in their own voice; a box for their own words; and, always, the one door to a person at INRP2P.

| He | Rule |
| --- | --- |
| Speaks of the deal on the page | Its step, whose move, its clock, its rail — never of another deal, never a figure that is not of record |
| Shows a clock | On his black glass, counting from the server's time; nothing ticks when no clock runs |
| Offers lines | Four at most, the likeliest first; a rare or alarming one ("I already paid" before the escrow) is heard, never offered |
| Is typed to | English and Hinglish are heard as the situation's own lines; what no rule hears goes to a model when the owner turned one on (it first only says which line it was) — and what he then still does not know, he says: a person is one tap away, never sent for by himself |
| Acts | Only the person's own commands that move no money: a person into the deal's chat, a question to the desk, stop looking, what he may send, not now |
| Never | Pays, confirms, disputes or accepts for anyone; says how a dispute will end; asks for a secret; keeps a transcript on screen |

One exchange is on screen at a time: what the person said sits small over his answer with **Start over**. A reply that
did something says so in green over his next line. On a deal's own page a move that leads to the deal reads "Back to the
deal". Reduced motion stills the words' arrival and the visor's fade; the conversation is the same.

A buyer's closed deal now says **"Deal closed. Don't pay for it."** and "Paid already? Tell me — I get a person": the
stage of a finished or closed deal keeps the box to ask him, because that is when a payment sent too late, or a bank's
recall, needs him.

### The way in, and a still room (owner, 2026-12-01)

The owner, as a new person on the Exchange: "he seems hidden — how would I know what to press"; the rings turning
around the robot "only load the system"; and after sending a line "everything froze, then the answer jumped in and
stretched the chat". What changed:

| | Rule |
| --- | --- |
| The way in | Wherever he speaks on a stage, the box **Ask Bhai anything…** sits under his words — the one control everyone knows. What is typed there opens the conversation already answering it (their line up, no hello in between); sent empty, it opens with the lines for that spot. On a phone's short Exchange stage the box stands under the rate, beside him. |
| The robot | Pressing him on a stage opens the conversation (pointer or finger only — it repeats the box, so it is not in the tab order). Under a pointer he says **Ask me**. |
| The masthead | His head carries the words **Ask Bhai** on a desk, while no deal of the person's grows out of the island. |
| Said | A line is on screen the moment it is sent: theirs over his bubble, his last words quieter, three lit dots by his name, `· · ·` on his visor. The answer's box eases to its new height; the list of lines under it too. Nothing answered — their words are back in the box. |
| Stays on the deal | The conversation names the deal it opened on with every next line, so the server reads that one deal and does not look through all of the person's deals again. |
| Still | Nothing on a page turns for ever: the arcs, orbit and radar rings around the stage robot are gone (a soft sun stays); the corner halo of an orange field, the room's dotted orbits and its drifting light are drawn and do not move. A page nobody touches draws nothing. |

Also found on the way: after his conversation was opened once, the stage's robot dropped out of its corner into the
page's flow — the conversation's stylesheet arrived after the page's and outweighed where the stage puts him. Where he
stands is now the page's to say whichever stylesheet lands last.

### Who Bhai is (owner, 2026-12-01)

"Bhai" is Hinglish for "bro": the elder brother who stands in the middle of a deal so nobody has to trust a stranger.
He is somebody, not a help page. The owner's words for what he was before: "dull — drops almost everything on a human,
answers like an unfriendly machine, no character, no emotion".

| | He |
| --- | --- |
| Sounds like | A sharp, warm elder brother who has seen a thousand deals: "I" and "you", short sentences, the first one is the answer. A word of Hinglish where it is natural ("Mast!", "likho jaise bolte ho"); English carries the facts |
| Feels | Glad when a deal lands or someone says hello; on guard at anything that smells like a scam; steady when the person is worried or angry — the worry first, then the fact that settles it. It shows on his face and in the word on his visor (`HI!`, `♥`, `HA!`, `HMM?`, `OOPS`, `SAFE`, `BYE`) |
| Never says | "Kindly", "please note", "unfortunately", "as an AI", "I can not answer that one myself" — or a figure that is not of record |
| Small talk | Answers as himself: who he is ("a robot, yes — never one pretending to be human"), how he is, what this place is, a joke about screenshots, an insult taken with grace, thanks, a goodbye |
| "I don't get it" | Says where things stand again, from the top, simply |
| Does not know | Says so in his own words, without guessing ("That one I don't know — and I won't guess with your money"), says what he can help with, and offers a person — one tap, or the word "person" in the bot's chat |
| A person | Comes when the person asks for one or taps for one. Never sent for by Bhai because a rule ran out |

The same character is the model's instructions when the owner has a model on (`PERSONA` in `packages/robot/src/voice.ts`);
the model also says how he feels (`tone`), and that is what his face shows.
