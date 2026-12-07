import { UsersService } from './users.service';
import { UsersController } from './users.controller';

describe('Registration phone ownership', () => {
  const priorMode = process.env.MBONGO_ACCOUNT_MODE;
  beforeEach(() => { process.env.MBONGO_ACCOUNT_MODE = 'self-service'; });
  afterEach(() => { if (priorMode === undefined) delete process.env.MBONGO_ACCOUNT_MODE; else process.env.MBONGO_ACCOUNT_MODE = priorMode; });
  const setup = () => {
    const db = { user: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'new-user', phone: '+243100000000', name: 'Fictitious', pinHash: 'not-public' }) }, $queryRaw: jest.fn().mockResolvedValue([]) };
    const service = new UsersService(db as never);
    return { db, service, controller: new UsersController(service, db as never) };
  };
  const body = { name: 'Fictitious', phone: '+243100000000', pin: '1234', email: 'owner@example.test' };
  it('refuses missing, invalid, expired or already used proof, including the alternative users route', async () => {
    const { db, service, controller } = setup();
    await expect(service.createUser(body)).rejects.toThrow('Vérification SMS');
    await expect(controller.create({ ...body, otpCode: '123456' })).rejects.toThrow('Vérification SMS');
    expect(db.user.create).not.toHaveBeenCalled();
  });
  it('creates a user only after consuming a valid register-purpose OTP', async () => {
    const { db, service } = setup();
    db.$queryRaw.mockResolvedValue([{ matched: true }] as never);
    await expect(service.createUser({ ...body, otpCode: '123456' })).resolves.toMatchObject({ id: 'new-user', phone: body.phone });
    expect(db.$queryRaw.mock.calls[0]).toContain('register');
    expect(db.$queryRaw.mock.calls[0][0].join('')).toContain('\"email\" IS NULL');
    expect(db.$queryRaw.mock.calls[0]).toContain(true);
    expect(db.user.create).toHaveBeenCalledTimes(1);
  });
});
