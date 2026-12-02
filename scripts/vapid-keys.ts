import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { webPushFromEnv } from '@inrp2p/adapters';

/**
 * The deployment's one VAPID key pair for Web Push (ADR 0033 §2.6, DEPLOYMENT §29).
 *
 *   node scripts/vapid-keys.ts ~/.inrp2p-push/vapid.json
 *
 * The private half goes into that file alone, readable by its owner only — for the worker's secret
 * (`WEB_PUSH_PRIVATE_KEY` in `inrp2p/worker`), never for a chat, a log or the repository. The public half is printed, for
 * the stack's `WebPushPublicKey` and Vercel's `WEB_PUSH_PUBLIC_KEY`. It refuses a file that exists: keep the pair, since a
 * new one drops every browser's subscription.
 */
const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/vapid-keys.ts <file for the pair>');
  process.exit(2);
}
if (existsSync(file)) {
  console.error(`${file} exists. Keep that pair: a new one drops every browser's subscription.`);
  process.exit(1);
}

// A JWK carries each coordinate at its full 32 bytes; an ECDH export may drop a leading zero, which the worker refuses.
const jwk = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url');
const privateKey = jwk.d!;
// The worker's own check at start, before the pair goes anywhere.
if (!webPushFromEnv({ WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: privateKey, WEB_PUSH_SUBJECT: 'https://inrp2p.com' })) {
  throw new Error('the new pair does not pass the worker’s check');
}

mkdirSync(path.dirname(path.resolve(file)), { recursive: true, mode: 0o700 });
writeFileSync(file, `${JSON.stringify({ WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: privateKey, created: new Date().toISOString() }, null, 2)}\n`, {
  mode: 0o600,
  flag: 'wx',
});
console.log(`WEB_PUSH_PUBLIC_KEY=${publicKey}`);
console.log(`The private half is in ${file}, readable by you alone.`);
