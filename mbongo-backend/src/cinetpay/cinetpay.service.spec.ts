import { CinetpayService } from './cinetpay.service';

describe('CinetPay v1 contract (all HTTP replaced)', () => {
  const previous = {
    key: process.env.CINETPAY_API_KEY,
    password: process.env.CINETPAY_API_PASSWORD,
    environment: process.env.CINETPAY_ENVIRONMENT,
  };
  let http: jest.SpiedFunction<typeof globalThis.fetch>;
  const address = (input: Parameters<typeof fetch>[0]) =>
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const auth = () =>
    new Response(
      JSON.stringify({
        code: 200,
        access_token: 'qa-provider-access-token',
        expires_in: 86400,
      }),
      { status: 200 },
    );
  const checkout = (
    reference = 'QA1',
    overrides: Record<string, unknown> = {},
  ) =>
    new Response(
      JSON.stringify({
        code: 200,
        merchant_transaction_id: reference,
        payment_token: 'qa-payment-token',
        notify_token: 'qa-notify-token',
        payment_url: 'https://secure.cinetpay.net/checkout/qa',
        ...overrides,
      }),
      { status: 200 },
    );
  const body = {
    transactionId: 'QA1',
    amount: 1010,
    currency: 'CDF',
    description: 'QA invoice',
  };
  beforeEach(() => {
    process.env.CINETPAY_API_KEY = 'sk_test_qa_fake_key';
    process.env.CINETPAY_API_PASSWORD = 'qa-private-password';
    process.env.CINETPAY_ENVIRONMENT = 'sandbox';
    http = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => {
    http.mockRestore();
    for (const [name, value] of [
      ['CINETPAY_API_KEY', previous.key],
      ['CINETPAY_API_PASSWORD', previous.password],
      ['CINETPAY_ENVIRONMENT', previous.environment],
    ]) {
      if (value === undefined) delete process.env[name!];
      else process.env[name!] = value;
    }
  });
  it('authenticates once, uses Bearer, and sends the exact total and required channel', async () => {
    http
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(checkout())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 100,
            status: 'SUCCESS',
            merchant_transaction_id: 'QA1',
            amount: '1010',
            currency: 'CDF',
          }),
        ),
      );
    const service = new CinetpayService();
    await service.initiateCheckout(body);
    const proof = await service.verifyPayment('QA1');
    expect(http).toHaveBeenCalledTimes(3);
    expect(http.mock.calls[0][0]).toBe(
      'https://api.cinetpay.net/v1/oauth/login',
    );
    expect(JSON.parse(http.mock.calls[0][1]?.body as string)).toEqual({
      api_key: 'sk_test_qa_fake_key',
      api_password: 'qa-private-password',
    });
    expect(
      new Headers(http.mock.calls[1][1]?.headers).get('Authorization'),
    ).toBe('Bearer qa-provider-access-token');
    expect(JSON.parse(http.mock.calls[1][1]?.body as string)).toMatchObject({
      amount: 1010,
      merchant_transaction_id: 'QA1',
      channel: 'PUSH',
      direct_pay: false,
    });
    expect(proof).toMatchObject({
      status: 'ACCEPTED',
      amount: 1010,
      currency: 'CDF',
      transactionId: 'QA1',
    });
    expect(JSON.stringify(service)).not.toContain('qa-private');
    expect(JSON.stringify(service)).not.toContain('qa-provider-access');
  });
  it.each([1.25, 1000.25, 99, 2_500_001, NaN, Infinity])(
    'never rounds or initiates an unsupported total %s',
    async (amount) => {
      await expect(
        new CinetpayService().initiateCheckout({ ...body, amount }),
      ).rejects.toThrow('total entier');
      expect(http).not.toHaveBeenCalled();
    },
  );
  it('coalesces concurrent authentication without mixing payment references', async () => {
    http.mockImplementation(
      (url: Parameters<typeof fetch>[0], options?: RequestInit) => {
        if (address(url).endsWith('/oauth/login'))
          return Promise.resolve(auth());
        const data = JSON.parse(
          typeof options?.body === 'string' ? options.body : '{}',
        ) as {
          merchant_transaction_id: string;
        };
        return Promise.resolve(checkout(data.merchant_transaction_id));
      },
    );
    const service = new CinetpayService();
    await Promise.all([
      service.initiateCheckout(body),
      service.initiateCheckout({ ...body, transactionId: 'QA2' }),
    ]);
    expect(
      http.mock.calls.filter(([url]) => address(url).endsWith('/oauth/login')),
    ).toHaveLength(1);
  });
  it('retries only an explicit expired-token rejection, with the same payment reference', async () => {
    http
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 1003, status: 'EXPIRED_TOKEN' })),
      )
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(checkout());
    await new CinetpayService().initiateCheckout(body);
    const requests = http.mock.calls.filter(([url]) =>
      address(url).endsWith('/v1/payment'),
    );
    expect(requests).toHaveLength(2);
    expect(requests[0][1]?.body).toBe(requests[1][1]?.body);
  });
  it('does not retry an unknown payment transport result', async () => {
    http
      .mockResolvedValueOnce(auth())
      .mockRejectedValueOnce(Error('network timeout'));
    await expect(new CinetpayService().initiateCheckout(body)).rejects.toThrow(
      'tentative existante',
    );
    expect(http).toHaveBeenCalledTimes(2);
  });
  it.each([
    { notify_token: '' },
    { merchant_transaction_id: 'OTHER' },
    { payment_url: 'https://attacker.invalid/pay' },
  ])('refuses unconfirmed checkout evidence %j', async (overrides) => {
    http
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(checkout('QA1', overrides));
    await expect(
      new CinetpayService().initiateCheckout(body),
    ).rejects.toThrow();
  });
  it('does not confuse a final failure with a pending response', async () => {
    http.mockResolvedValueOnce(auth()).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 2010,
          status: 'FAILED',
          merchant_transaction_id: 'QA1',
        }),
      ),
    );
    expect((await new CinetpayService().verifyPayment('QA1')).status).toBe(
      'FAILED',
    );
  });
  it('leaves absent monetary evidence absent, so settlement cannot infer it', async () => {
    http.mockResolvedValueOnce(auth()).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 100,
          status: 'SUCCESS',
          merchant_transaction_id: 'QA1',
        }),
      ),
    );
    const proof = await new CinetpayService().verifyPayment('QA1');
    expect(proof.amount).toBeUndefined();
    expect(proof.currency).toBeUndefined();
  });
  it('requires explicit production configuration and never mixes live keys with sandbox', async () => {
    process.env.CINETPAY_API_KEY = 'sk_live_qa_fake_key';
    expect(new CinetpayService().isConfigured()).toBe(false);
    process.env.CINETPAY_ENVIRONMENT = 'production';
    http.mockResolvedValueOnce(auth()).mockResolvedValueOnce(checkout());
    await new CinetpayService().initiateCheckout(body);
    expect(http.mock.calls[0][0]).toBe(
      'https://api.cinetpay.co/v1/oauth/login',
    );
  });
});
