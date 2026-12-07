import { Logger } from '@nestjs/common';
import { FcmService } from './fcm.service';

jest.mock('firebase-admin', () => ({
  apps: [],
  credential: { cert: jest.fn().mockReturnValue({}) },
  initializeApp: jest.fn().mockReturnValue({}),
  messaging: jest.fn(),
}));

describe('FCM notification delivery', () => {
  const original = process.env.FIREBASE_SERVICE_ACCOUNT;
  const admin = require('firebase-admin');
  const send = jest.fn();
  const multicast = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.FIREBASE_SERVICE_ACCOUNT = '{}';
    admin.messaging.mockReturnValue({ send, sendEachForMulticast: multicast });
    send.mockResolvedValue('accepted-message-id');
    multicast.mockResolvedValue({ successCount: 1, failureCount: 1 });
  });
  afterAll(() => {
    if (original === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT;
    else process.env.FIREBASE_SERVICE_ACCOUNT = original;
  });

  it('uses the bundled voice for foreground/background capable payloads', async () => {
    expect(await new FcmService().send({ token: 'device', title: 'Dépôt', body: 'Confirmé', data: { type: 'DEPOSIT_SUCCESS' } }))
      .toEqual({ sent: 1, failed: 0 });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      token: 'device', data: { type: 'DEPOSIT_SUCCESS' },
      android: { priority: 'high', notification: { channelId: 'mbongo_voice_v3', sound: 'mbongo_voice' } },
      apns: { payload: { aps: { sound: 'mbongo_voice.wav' } } },
    }));
  });

  it('waits for Firebase acceptance before reporting delivery', async () => {
    let complete!: (id: string) => void;
    send.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
    let finished = false;
    const result = new FcmService().send({ token: 'device', title: 'Test', body: 'Test' }).then(value => { finished = true; return value; });
    await Promise.resolve();
    expect(finished).toBe(false);
    complete('accepted');
    expect(await result).toEqual({ sent: 1, failed: 0 });
  });

  it('reports unconfigured Firebase as a failure without exposing tokens', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    expect(await new FcmService().send({ token: 'private-device-token', title: 'Private', body: 'Private' }))
      .toEqual({ sent: 0, failed: 1 });
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-device-token');
    expect(send).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('returns partial multicast results and handles provider rejection', async () => {
    const service = new FcmService();
    expect(await service.send({ tokens: ['a', 'b'], title: 'Test', body: 'Test' })).toEqual({ sent: 1, failed: 1 });
    send.mockRejectedValueOnce({ code: 'messaging/server-unavailable' });
    expect(await service.send({ token: 'a', title: 'Test', body: 'Test' })).toEqual({ sent: 0, failed: 1 });
  });
});
