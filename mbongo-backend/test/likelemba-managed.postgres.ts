import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { TontineService } from '../src/tontine/tontine.service';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { UsersService } from '../src/users/users.service';
import { AuthService } from '../src/auth/auth.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from '../src/auth/jwt.strategy';

async function main() {
  const raw = process.env.QA_DATABASE_URL ?? '';
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54333' || !/^\/mbongo_acceptance_qa(?:_\d+)?$/.test(url.pathname)) {
    throw new Error('Requires isolated local acceptance database on port 54333');
  }
  for (const key of ['DATABASE_URL', 'MBONGO_URL', 'DATABASE_URL_UNPOOLED', 'MBONGO_URL_UNPOOLED']) process.env[key] = raw;
  process.env.MBONGO_ACCOUNT_MODE = 'managed';
  const db = new PrismaService();
  await db.$connect();
  try {
    assert.equal(await db.user.count(), 0, 'Requires empty fixtures; never deletes real users');
    for (const id of ['a', 'b', 'c']) await db.user.create({ data: {
      id, name: `Fixture ${id}`, phone: `+24300000000${id.charCodeAt(0)}`, pinHash: 'no-real-login',
      wallet: { create: { balance: 10000, usdBalance: 1000 } },
    } });
    const service = new TontineService(db);
    const policy = { acceptedFeePercent: .5, acceptedFixedFee: 0 };
    const group = await service.create('a', { name: 'Likelemba QA', amount: 50, currency: 'USD', maxMembers: 3, ...policy });
    await service.join(group.inviteCode, 'b', policy);
    await service.join(group.inviteCode, 'c', policy);
    assert.equal((await service.getDetail(group.id, 'a')).status, 'PENDING');
    await assert.rejects(service.setOrder(group.id, 'b', ['c', 'b', 'a']));
    await assert.rejects(service.setOrder(group.id, 'a', ['a', 'a', 'c']));
    await service.setOrder(group.id, 'a', ['c', 'b', 'a']);
    await service.start(group.id, 'a');
    await assert.rejects(service.setOrder(group.id, 'a', ['a', 'b', 'c']));
    let lastRound = '';
    for (let index = 0; index < 3; index++) {
      const detail = await service.getDetail(group.id, 'a');
      const round = detail.activeRound!;
      assert.equal(round.beneficiaryId, ['c', 'b', 'a'][index]);
      lastRound = round.id;
      const key = `first-part-${index}-a`;
      await Promise.all([service.contribute(group.id, 'a', round.id, 20, key), service.contribute(group.id, 'a', round.id, 20, key)]);
      const partial = await service.getDetail(group.id, 'a');
      assert.equal(String(partial.rounds[ index ].myContribution!.amount), '20');
      assert.equal(String(partial.rounds[ index ].myRemaining), '30');
      assert.equal(String(partial.activeRound!.collectedAmount), '20');
      await assert.rejects(service.contribute(group.id, 'a', round.id, 31, `overpayment-${index}`));
      await assert.rejects(service.contribute(group.id, 'a', round.id, 19, key));
      await service.contribute(group.id, 'a', round.id, 30, `last-part-${index}-a`);
      await service.contribute(group.id, 'b', round.id, 50, `full-part-${index}-b`);
      await Promise.all([service.contribute(group.id, 'c', round.id, 50, `full-part-${index}-c`), service.contribute(group.id, 'c', round.id, 50, `full-part-${index}-c`)]);
      assert.equal(await db.transaction.count({ where: { idempotencyKey: `tontine-pot:${round.id}` } }), 1);
    }
    assert.equal((await service.getDetail(group.id, 'a')).status, 'COMPLETED');
    assert.equal((await service.contribute(group.id, 'c', lastRound, 50, 'full-part-2-c') as { replayed?: boolean }).replayed, true);
    for (const userId of ['a', 'b', 'c']) {
      const wallet = await db.wallet.findUniqueOrThrow({ where: { userId } });
      assert.equal(String(wallet.usdBalance), '999.25');
      assert.equal(String(wallet.balance), '10000');
    }
    await assert.rejects(service.cancel(group.id, 'a'));
    console.log('PASS Likelemba: partial contributions, concurrent retries, ordered 3-round payout, fees, exact USD/CDF conservation');
    const refundable = await service.create('a', { name: 'Refund QA', amount: 50, currency: 'USD', maxMembers: 2, ...policy });
    await service.join(refundable.inviteCode, 'b', policy);
    await service.start(refundable.id, 'a');
    const refundRound = (await service.getDetail(refundable.id, 'a')).activeRound!;
    await service.contribute(refundable.id, 'a', refundRound.id, 10, 'refundable-part-0001');
    await Promise.all([service.cancel(refundable.id, 'a'), service.cancel(refundable.id, 'a')]);
    assert.equal(String((await db.wallet.findUniqueOrThrow({ where: { userId: 'a' } })).usdBalance), '999.25');
    console.log('PASS cancellation: one exact refund of partial contributions');

    const backoffice = new BackofficeService(db, {} as never, {} as never, {} as never, undefined as never, undefined);
    const admin = { sub: 'isolated-staff', phone: '+243000000099' } as never;
    const created = await backoffice.createClient({ name: 'Managed QA', phone: '+243000000098' }, admin);
    const users = new UsersService(db);
    const jwt = new JwtService();
    const config = new ConfigService({ JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40) });
    const auth = new AuthService(users, jwt, config, db);
    const strategy = new JwtStrategy(config, db);
    const login = await auth.login({ phone: created.user.phone, pin: created.tempPin });
    assert.equal(login.user.mustChangePin, true);
    const payload = jwt.decode(login.tokens.accessToken);
    assert.equal((await strategy.validate(payload)).mustChangePin, true);
    await assert.rejects(auth.changePin(created.user.id, created.tempPin, created.tempPin));
    await auth.changePin(created.user.id, created.tempPin, '789123');
    await assert.rejects(strategy.validate(payload));
    const normal = await auth.login({ phone: created.user.phone, pin: '789123' });
    assert.equal(normal.user.mustChangePin, false);
    await backoffice.resetUserPin(created.user.id, admin);
    await assert.rejects(strategy.validate(jwt.decode(normal.tokens.accessToken)));
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: created.user.id } })).mustChangePin, true);
    await assert.rejects(users.createUser({ name: 'Public QA', phone: '+243000000097', pin: '123456' }));
    await assert.rejects(auth.loginWithOtp({ phone: created.user.phone, code: '123456' }));
    await assert.rejects(auth.resetPin({ phone: created.user.phone, code: '123456', newPin: '123456' }));
    console.log('PASS managed accounts: administrative creation/reset, mandatory PIN change, session revocation, closed public recovery');
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
