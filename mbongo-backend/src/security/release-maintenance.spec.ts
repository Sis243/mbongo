import {
  releaseMaintenance,
  sendReleaseMaintenance,
} from './release-maintenance';

describe('release maintenance window', () => {
  const previous = process.env.RELEASE_MAINTENANCE_MODE;
  afterEach(() => {
    if (previous === undefined) delete process.env.RELEASE_MAINTENANCE_MODE;
    else process.env.RELEASE_MAINTENANCE_MODE = previous;
  });
  it('returns a retryable response without entering application routes', () => {
    process.env.RELEASE_MAINTENANCE_MODE = 'true';
    const response = { statusCode: 200, setHeader: jest.fn(), end: jest.fn() };
    const next = jest.fn();
    releaseMaintenance({} as never, response as never, next);
    expect(response.statusCode).toBe(503);
    expect(response.setHeader).toHaveBeenCalledWith('retry-after', '60');
    expect(response.setHeader).toHaveBeenCalledWith(
      'cache-control',
      'no-store',
    );
    expect(next).not.toHaveBeenCalled();
  });
  it('is disabled unless explicitly enabled and never writes a response then', () => {
    process.env.RELEASE_MAINTENANCE_MODE = 'false';
    const response = { statusCode: 200, setHeader: jest.fn(), end: jest.fn() };
    expect(sendReleaseMaintenance(response as never)).toBe(false);
    expect(response.end).not.toHaveBeenCalled();
  });
});
