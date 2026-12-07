import { corsOptions } from './cors-options';

describe('HTTP origin policy for both server entry points', () => {
  const previousEnv = process.env.NODE_ENV;
  const previousOrigins = process.env.CORS_ALLOWED_ORIGINS;
  afterEach(() => {
    if (previousEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnv;
    if (previousOrigins === undefined) delete process.env.CORS_ALLOWED_ORIGINS; else process.env.CORS_ALLOWED_ORIGINS = previousOrigins;
  });
  it('accepts the production admin and native requests, refusing foreign and localhost origins', () => {
    process.env.NODE_ENV = 'production'; process.env.CORS_ALLOWED_ORIGINS = 'https://admin.example.test';
    const origin = corsOptions().origin as (origin: string | undefined, callback: (error: Error | null, allowed?: boolean) => void) => void;
    for (const value of ['https://admin.example.test', undefined]) {
      const done = jest.fn(); origin(value, done); expect(done).toHaveBeenCalledWith(null, true);
    }
    for (const value of ['https://foreign.example.test', 'http://localhost:3000']) {
      const done = jest.fn(); origin(value, done); expect(done).toHaveBeenCalledWith(expect.any(Error));
    }
  });
});
