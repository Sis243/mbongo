import { validateKycFile } from './validate-file';

describe('KYC content boundary', () => {
  const file = (buffer: Buffer, mimetype: string) => ({ buffer, size: buffer.length, mimetype, fieldname: 'front', originalname: 'untrusted' });
  it('rejects HTML relabelled as an image', () => {
    expect(() => validateKycFile(file(Buffer.from('<script>bad()</script>'), 'image/png'))).toThrow('incohérents');
  });
  it('accepts known signatures but does not claim malware scanning', () => {
    for (const [content, mime] of [[Buffer.from([0xff, 0xd8, 0xff, 0]), 'image/jpeg'], [Buffer.from('%PDF-1.7'), 'application/pdf']] as const) {
      expect(() => validateKycFile(file(content, mime))).not.toThrow();
    }
  });
  it('rejects empty, oversized and inconsistent lengths', () => {
    expect(() => validateKycFile(file(Buffer.alloc(0), 'image/png'))).toThrow();
    expect(() => validateKycFile(file(Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png'))).toThrow();
    expect(() => validateKycFile({ ...file(Buffer.from('%PDF-1.7'), 'application/pdf'), size: 2 })).toThrow();
  });
});
