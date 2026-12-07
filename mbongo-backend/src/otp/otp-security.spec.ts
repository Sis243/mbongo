import { OtpService } from './otp.service';

const priorAccountMode = process.env.MBONGO_ACCOUNT_MODE;
beforeEach(() => { process.env.MBONGO_ACCOUNT_MODE = 'self-service'; });
afterEach(() => { if (priorAccountMode === undefined) delete process.env.MBONGO_ACCOUNT_MODE; else process.env.MBONGO_ACCOUNT_MODE = priorAccountMode; });
import { consumeOtp } from './consume-otp';

describe('SMS OTP security with isolated adapters', () => {
  const setup = (count = 0, user: object | null = { id: 'test-user' }) => {
    const db = { $executeRaw: jest.fn(), $queryRaw: jest.fn().mockResolvedValue([{ count }]), $transaction: jest.fn(async work => work(db)), user: { findUnique: jest.fn().mockResolvedValue(user) } };
    const sms = { send: jest.fn().mockResolvedValue(undefined) };
    const email = { sendOtp: jest.fn() };
    const service = new OtpService(db as never, sms as never, email as never);
    return { db, sms, email, service };
  };

  it('does not save or deliver a fourth OTP in the same phone/purpose window', async () => {
    const { db, sms, service } = setup(3);
    await expect(service.requestOtp('+243100000000', 'register')).rejects.toMatchObject({ status: 429 });
    expect(sms.send).not.toHaveBeenCalled();
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it.each(['register', 'login', 'reset'] as const)('delivers %s only to the phone and never to a caller-chosen email', async purpose => {
    const { db, sms, email, service } = setup();
    await expect(service.requestOtp('+243100000000', purpose, 'other@example.test')).resolves.toMatchObject({ sent: true, via: 'sms' });
    expect(sms.send).toHaveBeenCalledWith('+243100000000', expect.stringMatching(/code MBONGO: [0-9]{6}/));
    expect(email.sendOtp).not.toHaveBeenCalled();
    expect(db.$executeRaw.mock.calls[2][0].join('')).toContain('NULL');
  });

  it.each(['login', 'reset'] as const)('does not issue a %s code for an unknown account', async purpose => {
    const { db, sms, service } = setup(0, null);
    await expect(service.requestOtp('+243100000000', purpose)).resolves.toMatchObject({ sent: false, via: 'none' });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(sms.send).not.toHaveBeenCalled();
  });

  it('reports SMS failure without trying the empty email quota', async () => {
    const { sms, email, service } = setup();
    sms.send.mockRejectedValue(new Error('provider failed'));
    await expect(service.requestOtp('+243100000000', 'register', 'other@example.test')).resolves.toMatchObject({ sent: false, via: 'none' });
    expect(email.sendOtp).not.toHaveBeenCalled();
  });

  it('does not consume a preview and requires an SMS-issued row for the final operation', async () => {
    const db = { $queryRaw: jest.fn().mockResolvedValue([{ matched: true }]) };
    const service = new OtpService(db as never, {} as never, undefined as never);
    await expect(service.verifyOtp('+243100000000', '123456', 'reset')).resolves.toEqual({ valid: true });
    expect(db.$queryRaw.mock.calls[0]).toContain(false);
    await expect(consumeOtp(db as never, '+243100000000', '123456', 'reset')).resolves.toBe(true);
    expect(db.$queryRaw.mock.calls[1]).toContain(true);
    const sql = db.$queryRaw.mock.calls[0][0].join('');
    expect(sql).toContain('"attempts" < 5');
    expect(sql).toContain('"email" IS NULL');
    db.$queryRaw.mockResolvedValue([]);
    await expect(consumeOtp(db as never, '+243100000000', '123456', 'register')).resolves.toBe(false);
  });
});
