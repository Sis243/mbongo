import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
async function main() {
  const origin = 'http://127.0.0.1:3338';
  const health = await fetch(origin).then((r) => r.json());
  assert.equal(health.mode, 'TOLL_DEMO');
  const credentials = JSON.parse(
    await readFile('../.release/toll-20261118/ACCES_DEMO_PRIVES.json', 'utf8'),
  );
  async function request(
    path: string,
    method = 'GET',
    body?: unknown,
    token?: string,
  ) {
    const r = await fetch(origin + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let data: Record<string, any>;
    try {
      data = JSON.parse(text);
    } catch {
      data = { text };
    }
    return { status: r.status, data, headers: r.headers };
  }
  assert.equal((await request('/toll/history')).status, 401);
  const admin = credentials.admins[0];
  const adminLogin = await request('/admin-auth/login', 'POST', {
    phone: admin.phone,
    pin: admin.pin,
  });
  assert.equal(adminLogin.status, 201);
  const adminToken = adminLogin.data.access_token;
  const op = credentials.operators[1];
  const reset = await request(
    '/backoffice/toll/operators/' + op.operator.id + '/reset-password',
    'POST',
    {},
    adminToken,
  );
  assert.equal(reset.status, 201);
  const temporaryPassword = reset.data.temporaryPassword;
  const first = await request('/toll/auth/login', 'POST', {
    phone: op.operator.phone,
    password: temporaryPassword,
  });
  assert.equal(first.status, 201);
  const initial = first.data.accessToken;
  assert.equal(
    (
      await request(
        '/toll/shifts',
        'POST',
        { siteId: credentials.companies[0].site.id, openingAmount: '0.00' },
        initial,
      )
    ).status,
    403,
  );
  const changed = await request(
    '/toll/auth/password',
    'POST',
    {
      currentPassword: temporaryPassword,
      newPassword: 'Individual-HTTP-Password-31',
    },
    initial,
  );
  assert.equal(changed.status, 201);
  const session = changed.data.accessToken;
  assert.equal(
    (await request('/toll/auth/me', 'GET', undefined, initial)).status,
    401,
  );
  assert.equal(
    (await request('/backoffice/toll', 'GET', undefined, session)).status,
    401,
  );
  assert.equal(
    (await request('/toll/history', 'GET', undefined, adminToken)).status,
    401,
  );
  assert.equal(
    (await request('/backoffice/toll', 'GET', undefined, adminToken)).status,
    200,
  );
  const opened = await request(
    '/toll/shifts',
    'POST',
    { siteId: credentials.companies[0].site.id, openingAmount: '0.00' },
    session,
  );
  assert.equal(opened.status, 201);
  const shiftId = opened.data.id;
  assert.equal(
    (
      await request(
        '/toll/shifts',
        'POST',
        { siteId: credentials.companies[1].site.id, openingAmount: '0.00' },
        session,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        '/toll/tickets/lookup',
        'POST',
        { shiftId, scan: 'https://127.0.0.1/private' },
        session,
      )
    ).status,
    400,
  );
  const ticket = await request(
    '/toll/tickets/lookup',
    'POST',
    { shiftId, scan: 'DEMO-003' },
    session,
  );
  assert.equal(ticket.status, 201);
  const payload = {
    shiftId,
    ticketId: ticket.data.id,
    digest: ticket.data.digest,
    method: 'CASH',
    idempotencyKey: 'http-recovery-key-01',
    cashReceived: true,
  };
  assert.equal(
    (
      await request(
        '/toll/attempts',
        'POST',
        { ...payload, amount: '0.01' },
        session,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        '/toll/attempts',
        'POST',
        { ...payload, beneficiaryReference: 'FORGED' },
        session,
      )
    ).status,
    400,
  );
  const race = await Promise.all([
    request('/toll/attempts', 'POST', payload, session),
    request(
      '/toll/attempts',
      'POST',
      { ...payload, idempotencyKey: 'http-other-key-02' },
      session,
    ),
  ]);
  assert.equal(race.filter((r) => r.status === 201).length, 1);
  const paid = race.find((r) => r.status === 201)!;
  assert.equal(paid.data.paymentStatus, 'CONFIRMED');
  assert.equal(paid.data.settlementStatus, 'PENDING');
  assert.equal(
    (
      await request(
        '/toll/attempts/' + paid.data.id + '/settle',
        'POST',
        {},
        session,
      )
    ).status,
    403,
  );
  const publicToken = new URL(paid.data.receiptUrl).pathname.split('/').pop();
  const verified = await request('/toll/public/receipts/' + publicToken);
  assert.equal(verified.status, 200);
  assert.equal(verified.data.valid, true);
  assert.equal(verified.data.agentReference, undefined);
  assert.equal(verified.data.bankReference, undefined);
  assert.equal(verified.headers.get('cache-control'), 'no-store');
  const image = await fetch(origin + '/toll/attempts/' + paid.data.id + '/qr', {
    headers: { Authorization: 'Bearer ' + session },
  });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  const bytes = new Uint8Array(await image.arrayBuffer());
  assert.deepEqual(
    Array.from(bytes.slice(0, 8)),
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
  const logout = await request('/toll/auth/logout', 'POST', {}, session);
  assert.equal(logout.status, 201);
  assert.equal(
    (await request('/toll/history', 'GET', undefined, session)).status,
    401,
  );
  const result = {
    mode: 'ISOLATED_LOCAL_DEMO',
    mandatoryPasswordChange: true,
    temporarySessionRevoked: true,
    tollTokenRejectedByAdmin: true,
    adminTokenRejectedByToll: true,
    crossSiteDenied: true,
    scanUrlRejected: true,
    amountAndBeneficiaryTamperingRejected: true,
    onePaymentUnderConcurrentHttpRequests: true,
    cashPaymentNotBankCredit: true,
    receiptPrivateFieldsOmitted: true,
    qrPngValid: true,
    logoutRevoked: true,
    realOperations: false,
  };
  await writeFile(
    '../.release/toll-20261118/http-tests.json',
    JSON.stringify(result, null, 2) + '\n',
  );
  console.log(
    'PASS HTTP guards, session lifecycle, company/site scope, tampering, payment concurrency, public receipt and QR.',
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
