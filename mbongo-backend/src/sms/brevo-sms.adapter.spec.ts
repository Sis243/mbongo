import { Logger } from '@nestjs/common';
import { BrevoSmsAdapter } from './brevo-sms.adapter';

describe('Brevo transactional SMS contract', () => {
  const originalKey = process.env.BREVO_API_KEY;
  const originalSender = process.env.BREVO_SMS_SENDER;
  afterEach(() => {
    jest.restoreAllMocks();
    if (originalKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = originalKey;
    if (originalSender === undefined) delete process.env.BREVO_SMS_SENDER;
    else process.env.BREVO_SMS_SENDER = originalSender;
  });

  it('uses the verified send endpoint and normalizes a local Congolese phone', async () => {
    process.env.BREVO_API_KEY = 'unit-test-key';
    process.env.BREVO_SMS_SENDER = 'MBONGO';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ messageId: 42 }), { status: 201 }));
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    await new BrevoSmsAdapter().send('0979710000', 'Code 123456');
    expect(fetchMock).toHaveBeenCalledWith('https://api.brevo.com/v3/transactionalSMS/send', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toMatchObject({ recipient: '+243979710000', sender: 'MBONGO', content: 'Code 123456', type: 'transactional' });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/123456|979710000|unit-test-key/);
  });

  it('rejects provider errors without logging recipient, key or code', async () => {
    process.env.BREVO_API_KEY = 'unit-test-key';
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('private provider response', { status: 401 }));
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    await expect(new BrevoSmsAdapter().send('+243100000000', 'Code 123456')).rejects.toThrow('401');
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/123456|243100000000|unit-test-key|private provider/);
  });

  it('does not report success without a provider message reference', async () => {
    process.env.BREVO_API_KEY = 'unit-test-key';
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    await expect(new BrevoSmsAdapter().send('+243100000000', 'Code 123456')).rejects.toThrow('sans référence');
  });
});
