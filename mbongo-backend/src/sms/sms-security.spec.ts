import { Logger } from '@nestjs/common';
import { BrevoSmsAdapter } from './brevo-sms.adapter';
import { ExternalSmsAdapter } from './external-sms.adapter';
import { ConsoleSmsAdapter } from './console-sms.adapter';
import { BrevoEmailService } from '../common/brevo-email.service';

describe('SMS adapters never log OTP contents', () => {
  it('fails closed without configuration and does not log a message or recipient', async () => {
    const previous = [process.env.BREVO_API_KEY, process.env.DIGIDREAM_API_KEY];
    delete process.env.BREVO_API_KEY; delete process.env.DIGIDREAM_API_KEY;
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    try {
      for (const adapter of [new BrevoSmsAdapter(), new ExternalSmsAdapter(), new ConsoleSmsAdapter()]) {
        await expect(adapter.send('+243100000000', 'OTP 123456')).rejects.toThrow();
      }
      await expect(new BrevoEmailService().send({ to: { email: 'owner@example.test' }, subject: 'Code 123456', htmlContent: 'Code 123456' })).rejects.toThrow();
      expect(JSON.stringify([...warn.mock.calls, ...log.mock.calls])).not.toMatch(/123456|243100000000/);
    } finally {
      warn.mockRestore(); log.mockRestore();
      for (const [i, key] of ['BREVO_API_KEY', 'DIGIDREAM_API_KEY'].entries()) {
        if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i];
      }
    }
  });
});
