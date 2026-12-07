/** Fictitious records for an empty, explicitly isolated local database only. */
import { PrismaService } from '../prisma/prisma.service';
import { TollService } from './toll.service';
import { TollAuth, TollActor } from './toll.auth';
import { TollConnectors } from './toll.ports';
export async function tollFixtures(db: PrismaService) {
  const ports = new TollConnectors();
  ports.assertDemo();
  if (
    (await db.tollCompany.count()) ||
    (await db.user.count()) ||
    (await db.wallet.count())
  )
    throw new Error(
      'Requires an empty local toll demo/QA database; existing records are never deleted',
    );
  const service = new TollService(db, ports),
    auth = new TollAuth(db, ports);
  const companies: Array<{
    company: { id: string; name: string; currency: string };
    site: { id: string; name: string };
    terminal: { id: string };
  }> = [];
  for (const config of [
    {
      name: 'Routes Démo CDF',
      currency: 'CDF',
      reference: 'DEMO-CADECO-CDF-A',
      policy: 'DEFERRED',
    },
    {
      name: 'Routes Démo USD',
      currency: 'USD',
      reference: 'DEMO-CADECO-USD-A',
      policy: 'PREFUNDED',
    },
  ]) {
    const co = await service.createCompany('DEMO-ADMIN-A', config),
      site = await service.createSite('DEMO-ADMIN-A', co.id, {
        name: 'Poste fictif ' + config.currency,
        timezone: 'Africa/Kinshasa',
      });
    await service.requestBank('DEMO-ADMIN-A', co.id, config.reference);
    await service.verifyBank('DEMO-ADMIN-B', co.id);
    if (config.policy === 'PREFUNDED')
      await db.tollFunding.create({
        data: {
          companyId: co.id,
          ownerReference: 'DEMO-RESPONSIBLE-COMPANY-' + co.id,
          currency: co.currency,
          available: '100.00',
          mode: 'DEMO',
        },
      });
    await service.activateDemo('DEMO-ADMIN-B', co.id, config.policy);
    await service.demoTickets('DEMO-ADMIN-A', site.id);
    const terminal = await service.addTerminal('DEMO-ADMIN-A', site.id, {
      label: 'POS fictif ' + co.currency,
      reference: 'DEMO-POS-' + co.currency,
    });
    companies.push({ company: co, site, terminal });
  }
  const operators: Array<{
    companyIndex: number;
    role: string;
    operator: { id: string; phone: string; name: string };
    temporaryPassword: string;
  }> = [];
  let num = 10;
  for (const [i, co] of companies.entries()) {
    for (const role of [
      'TOLL_AGENT',
      'TOLL_AGENT',
      'TOLL_SUPERVISOR',
      'TOLL_CONTROLLER',
      'TOLL_VIEWER',
    ]) {
      const op = await service.createOperator('DEMO-ADMIN-A', {
        companyId: co.company.id,
        name: 'Démo ' + role.replace('TOLL_', '') + ' ' + num,
        phone: '+2430000000' + num,
        roles: [role],
        siteIds: [co.site.id],
        perPaymentLimit: co.company.currency === 'USD' ? '50.00' : '100000.00',
      });
      operators.push({
        companyIndex: i,
        role,
        operator: op.operator,
        temporaryPassword: op.temporaryPassword,
      });
      num++;
    }
  }
  return { service, auth, ports, companies, operators };
}
export async function fixtureActor(
  auth: TollAuth,
  op: { operator: { phone: string }; temporaryPassword: string },
  newPassword: string,
  ip: string,
): Promise<{ actor: TollActor; accessToken: string }> {
  const first = await auth.login(op.operator.phone, op.temporaryPassword, ip);
  const firstActor = await auth.resolve(first.accessToken);
  const changed = await auth.change(
    firstActor,
    op.temporaryPassword,
    newPassword,
  );
  return {
    actor: await auth.resolve(changed.accessToken),
    accessToken: changed.accessToken,
  };
}
