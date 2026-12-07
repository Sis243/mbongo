import { Reflector } from '@nestjs/core';
import { SupportService } from './support.service';
import { BackofficeController } from '../backoffice/backoffice.controller';
import { AdminPermissionGuard } from '../admin-auth/guards/admin-permission.guard';

describe('Support access boundaries', () => {
  it('does not allow a client to read, reply to or close another client ticket', async () => {
    const db = { supportTicket: { findUnique: jest.fn().mockResolvedValue({ id: 'ticket-b', userId: 'b', status: 'OPEN' }), update: jest.fn() }, $transaction: jest.fn() };
    const service = new SupportService(db as never, {} as never, undefined as never);
    await expect(service.getMyTicket('a', 'ticket-b')).rejects.toThrow('Accès refusé');
    await expect(service.addUserMessage('a', 'ticket-b', 'message')).rejects.toThrow('Accès refusé');
    await expect(service.closeMyTicket('a', 'ticket-b')).rejects.toThrow('Accès refusé');
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.supportTicket.update).not.toHaveBeenCalled();
  });

  it('does not treat dashboard permission as authorization to handle support conversations', () => {
    const guard = new AdminPermissionGuard(new Reflector());
    for (const method of ['listSupportTickets', 'getSupportTicket', 'adminReply', 'updateSupportStatus'] as const) {
      const context = (permissions: string[]) => ({
        getHandler: () => BackofficeController.prototype[method], getClass: () => BackofficeController,
        switchToHttp: () => ({ getRequest: () => ({ admin: { roles: [], permissions } }) }),
      });
      expect(() => guard.canActivate(context(['VIEW_DASHBOARD']) as never)).toThrow('Permission admin insuffisante');
      expect(guard.canActivate(context(['MANAGE_SUPPORT']) as never)).toBe(true);
    }
  });
});
