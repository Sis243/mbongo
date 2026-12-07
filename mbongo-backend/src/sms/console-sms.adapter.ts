import { Injectable, Logger } from '@nestjs/common';
import type { SmsAdapter } from './sms-adapter.interface';

@Injectable()
export class ConsoleSmsAdapter implements SmsAdapter {
  private readonly logger = new Logger('SMS');

  async send(_to: string, _message: string): Promise<void> {
    this.logger.warn('Simulation SMS : aucun message transmis');
    throw new Error('Adaptateur SMS de simulation indisponible pour la livraison');
  }
}
