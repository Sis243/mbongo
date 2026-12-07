import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppService } from './app.service';
import { androidRelease } from './config/app-release';

describe('Published Android version contract', () => {
  const original = { version: process.env.APP_LATEST_VERSION, url: process.env.APP_DOWNLOAD_URL, build: process.env.APP_LATEST_BUILD_NUMBER };
  beforeEach(() => { delete process.env.APP_LATEST_BUILD_NUMBER; });
  afterEach(() => {
    if (original.version === undefined) delete process.env.APP_LATEST_VERSION;
    else process.env.APP_LATEST_VERSION = original.version;
    if (original.url === undefined) delete process.env.APP_DOWNLOAD_URL;
    else process.env.APP_DOWNLOAD_URL = original.url;
    if (original.build === undefined) delete process.env.APP_LATEST_BUILD_NUMBER;
    else process.env.APP_LATEST_BUILD_NUMBER = original.build;
  });
  it('announces the Flutter release with an HTTPS APK URL when no override exists', async () => {
    delete process.env.APP_LATEST_VERSION; delete process.env.APP_DOWNLOAD_URL;
    const db = { appSetting: { findUnique: jest.fn().mockResolvedValue(null) } };
    const result = await new AppService(db as never).getVersion();
    const flutter = readFileSync(join(__dirname, '../../pubspec.yaml'), 'utf8');
    expect(flutter).toMatch(new RegExp(`version: ${androidRelease.version.replaceAll('.', '\\.')}\\+${androidRelease.buildNumber}\\s`));
    expect(result.latestVersion).toBe(androidRelease.version);
    expect(result.buildNumber).toBe(androidRelease.buildNumber);
    expect(new URL(result.downloadUrl!).protocol).toBe('https:');
    expect(new URL(result.downloadUrl!).pathname).toContain(`${result.latestVersion}.apk`);
    expect(result.forceUpdate).toBe(false);
  });
  it('preserves explicitly configured version, URL and force-update policy', async () => {
    const settings = { app_latest_version: '9.1.0', app_download_url: 'https://example.invalid/approved.apk', app_force_update: 'true' };
    const db = { appSetting: { findUnique: jest.fn(async ({ where }) => ({ value: settings[where.key as keyof typeof settings] })) } };
    expect(await new AppService(db as never).getVersion()).toMatchObject({ latestVersion: '9.1.0', downloadUrl: settings.app_download_url, forceUpdate: true, buildNumber: null });
  });
  it('advertises an explicitly configured build for a same-version update', async () => {
    const settings = { app_latest_version: '1.0.6', app_latest_build_number: '9' };
    const db = { appSetting: { findUnique: jest.fn(async ({ where }) => ({ value: settings[where.key as keyof typeof settings] })) } };
    expect(await new AppService(db as never).getVersion()).toMatchObject({ latestVersion: '1.0.6', buildNumber: 9, forceUpdate: false });
  });
  it.each(['-1', '1.5', 'invalid', ''])('does not expose an invalid configured build %s', async value => {
    const db = { appSetting: { findUnique: jest.fn(async ({ where }) => where.key === 'app_latest_build_number' ? { value } : null) } };
    expect((await new AppService(db as never).getVersion()).buildNumber).toBeNull();
  });
});
