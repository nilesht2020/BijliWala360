import { createECDH, randomBytes } from 'node:crypto';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { BusinessConfigService } from '../../src/core/business-config/business-config.service';
import { b64url, generateVapidKeys } from '../../src/core/channels/web-push';
import { OUTBOX_MODEL, type OutboxDoc } from '../../src/core/database/core.schemas';
import { DomainEventBus } from '../../src/core/outbox/event-bus';
import { OutboxRelay, type EventPublisher } from '../../src/core/outbox/outbox.relay';
import type { PublishedEvent } from '../../src/core/outbox/outbox.service';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { PushService } from '../../src/modules/notifications/push.service';
import { UsersModule } from '../../src/modules/users/users.module';
import { signUpViaOtp } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

/** Web push (Phase 9, ARCHITECTURE §11.7): subscribe, then every new in-app message is pushed. */
describe('Web push notifications', () => {
  let t: TestApp;
  const vapid = generateVapidKeys();
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const browserKeys = () => {
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    return { p256dh: b64url.encode(ecdh.getPublicKey()), auth: b64url.encode(randomBytes(16)) };
  };
  const pumpOutbox = async () => {
    const bus = t.app.get(DomainEventBus);
    const publisher: EventPublisher = { publish: (e: PublishedEvent) => bus.dispatch(e) };
    await new OutboxRelay(t.app.get<Model<OutboxDoc>>(getModelToken(OUTBOX_MODEL)), publisher).tick();
  };

  beforeAll(async () => {
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    t = await createTestApp({ realAuth: true, imports: [UsersModule, AuthModule, NotificationsModule] });
    await t.app
      .get(BusinessConfigService)
      .set('notification.quietHours', { enabled: false, startMin: 0, endMin: 0 }, { system: 'test' });
  });

  afterAll(async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await t?.close();
  });

  it('subscribes a browser and pushes each new in-app notification once', async () => {
    const push = t.app.get(PushService);
    const sent: Array<{ url: string; headers: Record<string, string>; bytes: number }> = [];
    let status = 201;
    push.fetchFn = (async (url: string, init: RequestInit) => {
      sent.push({
        url,
        headers: init.headers as Record<string, string>,
        bytes: (init.body as Buffer).length,
      });
      return new Response(null, { status });
    }) as typeof fetch;

    const user = await signUpViaOtp(t, t.agent(), { name: 'Meera' });
    const cfg = await t.http().get('/api/v1/notifications/push').set(bearer(user.accessToken)).expect(200);
    expect(cfg.body.data).toEqual({ enabled: true, publicKey: vapid.publicKey, subscriptions: 0 });

    // Only real push services; valid keys.
    await t
      .http()
      .post('/api/v1/notifications/push/subscriptions')
      .set(bearer(user.accessToken))
      .send({ endpoint: 'https://169.254.169.254/latest/meta-data', keys: browserKeys() })
      .expect(400);
    const endpoint = 'https://fcm.googleapis.com/fcm/send/test-device-1';
    const sub = await t
      .http()
      .post('/api/v1/notifications/push/subscriptions')
      .set(bearer(user.accessToken))
      .send({ endpoint, keys: browserKeys() })
      .expect(200);
    expect(sub.body.data.subscriptions).toBe(1);

    await pumpOutbox(); // account.created → in-app message → push
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(endpoint);
    expect(sent[0]!.headers['Content-Encoding']).toBe('aes128gcm');
    expect(sent[0]!.headers.Authorization).toMatch(/^vapid t=.+, k=/);
    await pumpOutbox(); // nothing new: no second push
    expect(sent).toHaveLength(1);

    // A gone subscription (410) is removed.
    status = 410;
    expect(await push.sendToUser(user.userId, { title: 'x' })).toBe(0);
    const after = await t.http().get('/api/v1/notifications/push').set(bearer(user.accessToken)).expect(200);
    expect(after.body.data.subscriptions).toBe(0);
  });

  it('unsubscribes, and push can be switched off in settings', async () => {
    const user = await signUpViaOtp(t, t.agent());
    const endpoint = 'https://updates.push.services.mozilla.com/wpush/v2/abc';
    await t
      .http()
      .post('/api/v1/notifications/push/subscriptions')
      .set(bearer(user.accessToken))
      .send({ endpoint, keys: browserKeys() })
      .expect(200);
    const off = await t
      .http()
      .post('/api/v1/notifications/push/unsubscribe')
      .set(bearer(user.accessToken))
      .send({ endpoint })
      .expect(200);
    expect(off.body.data.subscriptions).toBe(0);

    await t.app.get(BusinessConfigService).set('notification.webPushEnabled', false, { system: 'test' });
    const cfg = await t.http().get('/api/v1/notifications/push').set(bearer(user.accessToken)).expect(200);
    expect(cfg.body.data.enabled).toBe(false);
    await t
      .http()
      .post('/api/v1/notifications/push/subscriptions')
      .set(bearer(user.accessToken))
      .send({ endpoint, keys: browserKeys() })
      .expect(422);
  });
});
