import { strict as assert } from 'node:assert';
import { PrismaService } from '../src/prisma/prisma.service';
import { fixtureActor, tollFixtures } from '../src/toll/toll.fixture';
import { amount, minor } from '../src/toll/toll.money';
import type { TollActor } from '../src/toll/toll.auth';
async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '54331' ||
    !/^\/mbongo_toll_qa_\d+$/.test(url.pathname)
  )
    throw new Error('Only an isolated local toll QA database is allowed');
  for (const key of [
    'DATABASE_URL',
    'MBONGO_URL',
    'DATABASE_URL_UNPOOLED',
    'MBONGO_URL_UNPOOLED',
  ])
    process.env[key] = raw;
  process.env.TOLL_DEMO_MODE = 'true';
  process.env.NODE_ENV = 'test';
  const db = new PrismaService();
  await db.$connect();
  try {
    const f = await tollFixtures(db);
    const { service, auth } = f;
    const [cdf, usd] = f.companies;
    const actors: TollActor[] = [];
    for (const [i, op] of f.operators.entries())
      actors.push(
        (
          await fixtureActor(
            auth,
            op,
            'Individual-Test-Password-' + i,
            'fixture-' + i,
          )
        ).actor,
      );
    const [a, b, supervisor, controller, viewer, ua, ub, us, uc, uv] = actors;
    assert.equal(amount(minor('0.10') + minor('0.20')), '0.30');
    assert.throws(() => minor(0.3));
    assert.throws(() => minor('0.001'));
    const s = await service.openShift(a, cdf.site.id, '0.00'),
      s2 = await service.openShift(b, cdf.site.id, '0.00');
    await assert.rejects(service.openShift(a, cdf.site.id, '0.00'));
    await assert.rejects(service.openShift(ua, cdf.site.id, '0.00'));
    for (const scan of [
      'UNKNOWN',
      'DEMO-EXPIRED',
      'DEMO-CANCELLED',
      'https://internal.invalid/secret',
      '{"issuer":"DEMO-ISSUER","reference":"DEMO-001","amount":"1"}',
    ])
      await assert.rejects(service.lookup(a, s.id, scan));
    const t = await service.lookup(a, s.id, 'DEMO-001'),
      t2 = await service.lookup(b, s2.id, 'DEMO-001');
    const pay = (
      actor: typeof a,
      shiftId: string,
      ticket: typeof t,
      key: string,
      method = 'CASH',
    ) =>
      service.pay(actor, {
        shiftId,
        ticketId: ticket.id,
        digest: ticket.digest,
        method,
        idempotencyKey: key,
        cashReceived: true,
      });
    await assert.rejects(pay(viewer, s.id, t, 'viewer-key-01'));
    await assert.rejects(pay(a, s.id, t, 'wallet-key-01', 'WALLET'));
    const raced = await Promise.allSettled([
      pay(a, s.id, t, 'cash-race-key-a'),
      pay(b, s2.id, t2, 'cash-race-key-b'),
    ]);
    assert.equal(raced.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await db.tollAttempt.count({ where: { ticketId: t.id } }), 1);
    const winner = raced[0].status === 'fulfilled' ? a : b;
    const ws = winner.id === a.id ? s : s2;
    const successful = raced.find(
      (r) => r.status === 'fulfilled',
    ) as PromiseFulfilledResult<Awaited<ReturnType<typeof pay>>>;
    const receipt = successful.value;
    assert.equal(receipt.paymentStatus, 'CONFIRMED');
    assert.equal(receipt.settlementStatus, 'PENDING');
    assert.equal(
      await db.tollPosting.count({ where: { kind: 'BANK_CREDIT' } }),
      0,
    );
    const key = winner.id === a.id ? 'cash-race-key-a' : 'cash-race-key-b';
    assert.equal((await pay(winner, ws.id, t, key)).id, receipt.id);
    await assert.rejects(service.poll(ua, receipt.id));
    await assert.rejects(service.settle(supervisor, receipt.id));
    await assert.rejects(service.settle(winner, receipt.id));
    const qr = new URL(receipt.receiptUrl!).pathname.split('/').pop()!;
    const publicData = await service.publicReceipt(qr);
    assert.equal(publicData.valid, true);
    assert.ok(!JSON.stringify(publicData).includes(winner.id));
    assert.ok(!JSON.stringify(publicData).includes('bankReference'));
    const passages = await Promise.allSettled([
      service.consume(controller, qr),
      service.consume(controller, qr),
    ]);
    assert.equal(passages.filter((x) => x.status === 'fulfilled').length, 1);
    await assert.rejects(service.consume(uc, qr));
    const failedPrint = await service.printed(winner, receipt.id, 'FAILED'),
      reprint = await service.printed(winner, receipt.id, 'UNKNOWN');
    assert.equal(failedPrint.receipt.id, reprint.receipt.id);
    assert.equal(reprint.duplicate, true);
    assert.equal(reprint.receipt.receiptUrl, receipt.receiptUrl);
    console.log(
      'PASS scoped roles, ticket trust, exact money, concurrent payment, idempotence, public privacy, unique passage and printer failure',
    );
    const changed = await service.lookup(winner, ws.id, 'DEMO-002');
    await db.tollTicket.update({
      where: { id: changed.id },
      data: { amount: '5500.00' },
    });
    await assert.rejects(pay(winner, ws.id, changed, 'tampered-digest-key'));
    const digi = await service.lookup(winner, ws.id, 'DEMO-SYNCFAIL');
    const pending = await pay(
      winner,
      ws.id,
      digi,
      'digital-key-001',
      'DEMO_DIGITAL',
    );
    assert.equal(pending.paymentStatus, 'UNKNOWN');
    assert.equal(pending.receiptUrl, null);
    const approval = new URL(
      (pending as typeof pending & { demoPayerUrl: string }).demoPayerUrl,
    ).pathname
      .split('/')
      .pop()!;
    await assert.rejects(service.submitShift(winner, ws.id, '5000.00'));
    await service.approveDemoPayment(approval, 'CONFIRM');
    await service.approveDemoPayment(approval, 'CONFIRM');
    await assert.rejects(service.approveDemoPayment(approval, 'DECLINE'));
    const paid = await service.poll(winner, pending.id);
    assert.equal(paid.paymentStatus, 'CONFIRMED');
    assert.equal((await service.byKey(winner, 'digital-key-001')).id, paid.id);
    await service.synchronise(supervisor);
    assert.equal(
      (
        await db.tollOutbox.findUniqueOrThrow({
          where: { attemptId_kind: { attemptId: paid.id, kind: 'PAID' } },
        })
      ).status,
      'PENDING',
    );
    assert.equal(
      (await service.poll(winner, paid.id)).paymentStatus,
      'CONFIRMED',
    );
    await db.tollOutbox.updateMany({
      where: { attemptId: paid.id, status: 'PENDING' },
      data: { nextAttemptAt: new Date(0) },
    });
    await service.synchronise(supervisor);
    await service.synchronise(supervisor);
    assert.equal(
      (
        await db.tollOutbox.findUniqueOrThrow({
          where: { attemptId_kind: { attemptId: paid.id, kind: 'PAID' } },
        })
      ).attempts,
      2,
    );
    await service.settle(supervisor, paid.id);
    await service.settle(supervisor, paid.id);
    assert.equal(
      await db.tollPosting.count({
        where: { attemptId: paid.id, kind: 'BANK_CREDIT' },
      }),
      1,
    );
    await service.refund(
      supervisor,
      paid.id,
      'Remboursement fictif demandé par le payeur',
    );
    const refunded = await service.publicReceipt(
      new URL(paid.receiptUrl!).pathname.split('/').pop()!,
    );
    assert.equal(refunded.paymentStatus, 'REFUNDED');
    assert.equal(refunded.valid, false);
    assert.equal(refunded.passageStatus, 'REVOKED');
    const remittance = await service.submitShift(winner, ws.id, '4000.00');
    assert.equal(remittance.cashVariance?.toFixed(2), '-1000.00');
    await service.reviewShift(supervisor, ws.id, {
      remittedCash: '4000.00',
      reason: 'Écart réel simulé et conservé pour résolution',
      depositReference: 'DEMO-DEPOSIT-' + ws.id,
    });
    await assert.rejects(service.settle(supervisor, receipt.id));
    console.log(
      'PASS changed amount, uncertain digital result, repeated confirmations, failed issuer sync, refund visibility and cash shortfall without fabricated bank credit',
    );
    const su = await service.openShift(ua, usd.site.id, '0.00');
    const ut = await service.lookup(ua, su.id, 'DEMO-001');
    await db.tollFunding.update({
      where: { companyId: usd.company.id },
      data: { available: '1.00' },
    });
    await assert.rejects(pay(ua, su.id, ut, 'prefund-key-001', 'PREFUNDED'));
    assert.equal(await db.tollAttempt.count({ where: { ticketId: ut.id } }), 0);
    await db.tollFunding.update({
      where: { companyId: usd.company.id },
      data: { available: '100.00' },
    });
    const up = await pay(ua, su.id, ut, 'prefund-key-001', 'PREFUNDED');
    assert.equal(
      (
        await db.tollFunding.findUniqueOrThrow({
          where: { companyId: usd.company.id },
        })
      ).available.toFixed(2),
      '97.50',
    );
    await service.settle(us, up.id);
    assert.equal((await service.poll(ua, up.id)).settlementStatus, 'CONFIRMED');
    await assert.rejects(service.verifyBank('DEMO-ADMIN-A', cdf.company.id));
    const extra = await service.createOperator('DEMO-ADMIN-A', {
      companyId: cdf.company.id,
      name: 'Temporaire de test',
      phone: '+243000000099',
      roles: ['TOLL_AGENT'],
      siteIds: [cdf.site.id],
      perPaymentLimit: '10000.00',
    });
    const tempSession = await auth.login(
      extra.operator.phone,
      extra.temporaryPassword,
      'temp-test',
    );
    const tempActor = await auth.resolve(tempSession.accessToken);
    await assert.rejects(service.openShift(tempActor, cdf.site.id, '0.00'));
    await auth.change(
      tempActor,
      extra.temporaryPassword,
      'Changed-Individual-Password',
    );
    await assert.rejects(auth.resolve(tempSession.accessToken));
    const revoked = await auth.login(
      extra.operator.phone,
      'Changed-Individual-Password',
      'temp-logout-race',
    );
    const revokedActor = await auth.resolve(revoked.accessToken);
    await auth.logout(revokedActor);
    await assert.rejects(
      auth.change(
        revokedActor,
        'Changed-Individual-Password',
        'Another-New-Password-For-Test',
      ),
    );
    const logged = await auth.login(
      extra.operator.phone,
      'Changed-Individual-Password',
      'temp-relogin',
    );
    await service.resetOperator('DEMO-ADMIN-A', extra.operator.id);
    await assert.rejects(auth.resolve(logged.accessToken));
    await service.suspendOperator('DEMO-ADMIN-A', a.id, false);
    await assert.rejects(service.history(a));
    await service.updateOperatorAccess('DEMO-ADMIN-A', b.id, {
      roles: ['TOLL_VIEWER'],
      siteIds: [cdf.site.id],
      perPaymentLimit: '10000.00',
    });
    await assert.rejects(service.history(b));
    const viewerSession = await auth.login(
      f.operators[1].operator.phone,
      'Individual-Test-Password-1',
      'changed-access',
    );
    const viewerActor = await auth.resolve(viewerSession.accessToken);
    await assert.rejects(service.openShift(viewerActor, cdf.site.id, '0.00'));
    await assert.rejects(
      db.tollTicket.update({ where: { id: ut.id }, data: { amount: '-1.00' } }),
    );
    assert.equal(await db.wallet.count(), 0);
    assert.equal(await db.transaction.count(), 0);
    console.log(
      'PASS insufficient/identified prefunding, separate bank verification, mandatory password change, reset/suspension revocation; no customer wallets or real transactions touched',
    );
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    assert.throws(() => f.ports.assertDemo());
    process.env.NODE_ENV = before;
    console.log(
      'PASS production demo lock. All toll PostgreSQL checks passed.',
    );
  } finally {
    await db.$disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
