import { timingSafeEqual } from 'node:crypto';
import { telegramFromEnv, telegramWebhookSecret } from '@inrp2p/adapters';
import { askRobot } from '@inrp2p/robot';
import { getRuntime } from '../../../../server/runtime.ts';
import { surfaceForHost } from '../../../../server/surface.ts';
import { logMindError, personOfTelegramChat, robotDeskEmail, robotMind, robotSceneForUser } from '../../../../server/robot.ts';
import { type TelegramUpdate, handleTelegramUpdate } from '../../../../server/telegram-bot.ts';

export const dynamic = 'force-dynamic';

const ok = () => new Response('ok', { status: 200, headers: { 'cache-control': 'no-store' } });
const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The bot's webhook (docs/adr/0020-desks.md §2.14, ADR 0042), on the public host only. Telegram sends the secret the
 * webhook was set with; anything without it is refused. What the bot says to a message or a press of its buttons is
 * `server/telegram-bot.ts`; Bhai's answers come from what is true for the person whose chat it is — the deal in front of
 * them first (ADR 0034, ADR 0041); the game it sends and opens is SuperCricket (ADR 0051). It always acknowledges an update, so Telegram never retries one it should not.
 */
export async function POST(request: Request): Promise<Response> {
  const rt = getRuntime();
  if (surfaceForHost(request.headers.get('host'), rt.hosts) !== 'PUBLIC') return notFound();
  const secret = telegramWebhookSecret();
  const bot = telegramFromEnv();
  if (!secret || !bot) return notFound();
  if (!sameSecret(request.headers.get('x-telegram-bot-api-secret-token') ?? '', secret)) return new Response('Unauthorized', { status: 401 });
  if (Number(request.headers.get('content-length') ?? '0') > 65_536) return new Response('Too large', { status: 413 });

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return ok();
  }
  const db = rt.appDb;
  try {
    await handleTelegramUpdate({
      db,
      bot,
      appBase: rt.hosts.appHost ? `https://${rt.hosts.appHost}` : null,
      // The game's page is the public site's (ADR 0051), and its passes are signed with the webhook's own secret.
      siteBase: rt.hosts.publicHost ? `https://${rt.hosts.publicHost}` : null,
      gameSecret: secret,
      personOf: (chatId) => personOfTelegramChat(db, chatId),
      ask: async ({ chatId, person, text }) => {
        // The person's own deals, read as their pages read them, so the answer is about the deal in front of them.
        const scene = person ? await robotSceneForUser(db, person) : null;
        return askRobot(db, { mind: robotMind(), deskEmail: robotDeskEmail(), onMindError: logMindError }, {
          userId: person, channel: 'TELEGRAM', telegramChatId: String(chatId), text, deal: scene?.deal ?? null, waiting: scene?.waiting ?? null, dealOf: scene?.dealOf,
        });
      },
    }, update);
  } catch (e) {
    console.error(`telegram webhook: update ${update.update_id ?? '?'} not answered: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
  }
  return ok();
}
