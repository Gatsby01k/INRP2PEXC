import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VapidWebPush, isPushServiceEndpoint } from '../src/web-push.ts';

/**
 * Security gate (SECURITY §7b, §10): the server posts to the address a push subscription names, and the person who
 * subscribes chooses that address. It may name a browser's push service and nothing else, or the server knocks wherever
 * it is told — a collector that learns what we send and when, an address inside a network, a port nobody watches.
 *
 * If this fails, the change is wrong until shown otherwise. A browser whose push service is not here gets its own
 * entry in `PUSH_SERVICE_HOSTS` or `PUSH_SERVICE_DOMAINS`, named by the browser's maker — never a looser match.
 */
const ALLOWED = [
  'https://fcm.googleapis.com/fcm/send/dGVzdA:APA91bH-example',
  'https://fcm.googleapis.com/wp/dGVzdA',
  'https://android.googleapis.com/gcm/send/dGVzdA',
  'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABexample',
  'https://web.push.apple.com/QGuQyavXutnMtvNCexample',
  'https://wns2-par02p.notify.windows.com/w/?token=BQYAAADexample',
];

const REFUSED: Record<string, string> = {
  'https://collector.oast.example/x': 'a host the subscriber chose',
  'https://192.0.2.1/x': 'an address, not a name',
  'https://127.0.0.1/x': 'this machine',
  'https://169.254.169.254/latest/meta-data/': 'a cloud metadata address',
  'https://[::1]/x': 'an IPv6 address',
  'https://localhost/x': 'this machine by name',
  'http://fcm.googleapis.com/fcm/send/x': 'not https',
  'https://fcm.googleapis.com:8443/fcm/send/x': 'another port',
  'https://user:secret@fcm.googleapis.com/fcm/send/x': 'a user in the address',
  'https://fcm.googleapis.com.collector.example/x': 'a push service’s name inside someone else’s',
  'https://collector.example/fcm.googleapis.com/x': 'a push service’s name in the path',
  'https://notify.windows.com.collector.example/x': 'a push service’s domain inside someone else’s',
  'https://push.apple.com.collector.example/x': 'a push service’s domain inside someone else’s',
  'https://fcm.googleapis.com./x': 'a name with a trailing dot',
  [`https://fcm.googleapis.com/fcm/send/${'a'.repeat(1000)}`]: 'longer than any push service gives',
  'ftp://fcm.googleapis.com/x': 'not https',
  'not an address': 'not an address',
  '': 'nothing',
};

describe('security gate: push goes to push services only', () => {
  it('takes the addresses browsers’ push services give', () => {
    expect(ALLOWED.filter((a) => !isPushServiceEndpoint(a))).toEqual([]);
  });

  it('refuses every other address, whatever it looks like', () => {
    expect(Object.entries(REFUSED).filter(([a]) => isPushServiceEndpoint(a)).map(([a, why]) => `${a.slice(0, 60)} (${why})`)).toEqual([]);
  });

  it('the sender posts nothing to an address outside them, and follows no redirect from one inside', async () => {
    const vapid = createECDH('prime256v1');
    vapid.generateKeys();
    const browser = createECDH('prime256v1');
    browser.generateKeys();
    const keys = { p256dh: browser.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') };
    const calls: { url: string; init: RequestInit }[] = [];
    const push = new VapidWebPush({
      publicKey: vapid.getPublicKey().toString('base64url'), privateKey: vapid.getPrivateKey().toString('base64url'), subject: 'mailto:ops@example.test',
      fetchImpl: (async (url: string | URL, init?: RequestInit) => {
        calls.push({ url: String(url), init: init! });
        return new Response(null, { status: 201 });
      }) as typeof fetch,
    });
    for (const address of Object.keys(REFUSED)) {
      await expect(push.send({ endpoint: address, ...keys }, { title: 'T', body: 'B', url: null })).rejects.toMatchObject({ code: 'PUSH_BAD_ENDPOINT', retryable: false });
    }
    expect(calls).toEqual([]);
    await push.send({ endpoint: ALLOWED[0]!, ...keys }, { title: 'T', body: 'B', url: null });
    expect(calls.map((c) => [c.url, c.init.redirect])).toEqual([[ALLOWED[0], 'error']]);
  });

  it('subscribing and sending both hold an address to it, so one kept from before is never posted to', () => {
    const source = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
    expect(source('packages/clients/src/push.ts')).toMatch(/if \(!isPushServiceEndpoint\(endpoint\)\) throw new DomainError/);
    expect(source('packages/notifications/src/push.ts')).toMatch(/if \(!isPushServiceEndpoint\(d\.endpoint\)\) \{/);
  });
});
