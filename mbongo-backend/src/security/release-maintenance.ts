import type { ServerResponse } from 'node:http';
import type { Request, Response, NextFunction } from 'express';

export function sendReleaseMaintenance(
  response: Pick<ServerResponse, 'statusCode' | 'setHeader' | 'end'>,
): boolean {
  if (process.env.RELEASE_MAINTENANCE_MODE !== 'true') return false;
  response.statusCode = 503;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.setHeader('cache-control', 'no-store');
  response.setHeader('retry-after', '60');
  response.setHeader('x-content-type-options', 'nosniff');
  response.end(
    JSON.stringify({
      statusCode: 503,
      message: 'Mise à jour en cours. Réessayez dans quelques minutes.',
    }),
  );
  return true;
}

export function releaseMaintenance(
  _request: Request,
  response: Response,
  next: NextFunction,
) {
  if (!sendReleaseMaintenance(response)) next();
}
