import { describe, expect, it } from 'vitest';
import { createAppServer } from '../index.js';

describe('server health endpoint', () => {
  it('responds with ok: true on /health', async () => {
    const { httpServer, close } = createAppServer({ clientOrigin: 'http://localhost:3000' });
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        resolve();
      });
    });

    try {
      const address = httpServer.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected numeric server port');
      }
      const res = await fetch(`http://127.0.0.1:${address.port}/health`);
      expect(res.status).toBe(200);
      const json = (await res.json()) as { ok: boolean; service: string };
      expect(json.ok).toBe(true);
      expect(json.service).toContain('Tycoon Yatra');
    } finally {
      await close();
    }
  });
});
