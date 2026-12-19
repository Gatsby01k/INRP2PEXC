import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakeWebPush } from '@inrp2p/adapters';
import { subscribePush } from '@inrp2p/clients';
import { runAs } from '@inrp2p/identity/testing';
import { queuePush, sendPushDeliveries } from '@inrp2p/notifications';
import { type World, createWorld } from '../../packages/settlement/test/world.ts';

/**
 * Security gate (SECURITY §7b, §10): a push subscription names the address the server posts to, and only a browser's
 * push service may be that address — when the subscription is made, and again each time something is sent, so one
 * stored before the rule is dropped the first time it would be used and nothing is ever posted to it.
 */
let w: World;
const keys = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), userAgent: 'test' };
const subscribe = (endpoint: string) => runAs(w.app, subscribePush(w.acceptor.actor), w.acceptor.ref, 'push.subscribe', { endpoint, ...keys });
const alert = (dedupeKey: string) => ({ clientId: w.clientId, userId: null, dedupeKey, title: 'A buyer is ready', body: 'Open the Exchange.', url: '/exchange' });

beforeAll(async () => {
  w = await createWorld('push-gate');
}, 180_000);
afterAll(async () => w.close());

describe('security gate: push subscriptions name push services only', () => {
  it('a subscription naming anything else is refused, and nothing of it is kept', async () => {
    for (const endpoint of [
      'https://collector.oast.example/x',
      'https://192.0.2.1/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://user:secret@fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.collector.example/x',
    ]) {
      await expect(subscribe(endpoint), endpoint).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(await w.app.selectFrom('push_subscription').select('endpoint').execute()).toEqual([]);
    await subscribe('https://fcm.googleapis.com/fcm/send/gate-1');
    expect(await w.app.selectFrom('push_subscription').select(['endpoint', 'status']).execute()).toEqual([{ endpoint: 'https://fcm.googleapis.com/fcm/send/gate-1', status: 'ACTIVE' }]);
  });

  it('one stored before the rule is never posted to: its first message drops it, the push service’s still arrives', async () => {
    const member = await w.app.selectFrom('client_user').select('id').where('user_id', '=', w.acceptor.userId).where('client_id', '=', w.clientId).executeTakeFirstOrThrow();
    const kept = await w.app.insertInto('push_subscription')
      .values({ client_user_id: member.id, endpoint: 'https://collector.oast.example/kept', p256dh: 'C'.repeat(87), auth: 'D'.repeat(22), user_agent: 'test' })
      .returning('id').executeTakeFirstOrThrow();
    const phone = new FakeWebPush();

    const first = await queuePush(w.app, alert('gate:push:1'));
    expect(first).toHaveLength(2);
    expect(await sendPushDeliveries(w.app, phone, first)).toEqual({ sent: 1, failed: 1 });
    expect(phone.sent.map((s) => s.target.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/gate-1']);
    expect(await w.app.selectFrom('push_subscription').select(['status', 'revoke_reason']).where('id', '=', kept.id).executeTakeFirstOrThrow())
      .toEqual({ status: 'REVOKED', revoke_reason: 'not a push service' });
    expect(await w.app.selectFrom('push_delivery').select('last_error').where('push_subscription_id', '=', kept.id).execute()).toEqual([{ last_error: 'PUSH_BAD_ENDPOINT' }]);

    // Dropped, it is not even queued again.
    const second = await queuePush(w.app, alert('gate:push:2'));
    expect(second).toHaveLength(1);
    expect(await sendPushDeliveries(w.app, phone, second)).toEqual({ sent: 1, failed: 0 });
    expect(phone.sent.map((s) => s.target.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/gate-1', 'https://fcm.googleapis.com/fcm/send/gate-1']);
  });
});
