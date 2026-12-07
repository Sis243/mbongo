import express from 'express';
import request from 'supertest';
import multer from 'multer';

describe('multipart upload boundary', () => {
  const createApp = () => {
    const app = express();
    const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8, files: 1 } });
    app.post('/upload', upload.single('document'), (req, res) => {
      res.json({ size: (req as express.Request & { file?: { size: number } }).file?.size });
    });
    app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(400).json({ message: error.message });
    });
    return app;
  };

  it('parses a small document in memory without any external service', async () => {
    await request(createApp()).post('/upload').attach('document', Buffer.from('document'), 'document.txt').expect(200, { size: 8 });
  });

  it('rejects a document larger than the configured limit', async () => {
    await request(createApp()).post('/upload').attach('document', Buffer.alloc(32), 'document.txt').expect(400);
  });
});
