import { describe, expect, it } from 'vitest';
import { createAppServer } from '../index.js';
import { isLanModeEnabled, isOriginAllowed, isPrivateLanHostname } from '../utils/cors.js';

describe('CORS and LAN origin validation', () => {
  it('defaults LAN_MODE to false unless explicitly set to true', () => {
    expect(isLanModeEnabled(undefined)).toBe(false);
    expect(isLanModeEnabled('')).toBe(false);
    expect(isLanModeEnabled('false')).toBe(false);
    expect(isLanModeEnabled('1')).toBe(false);
    expect(isLanModeEnabled('true')).toBe(true);
    expect(isLanModeEnabled(' TRUE ')).toBe(true);
  });

  it('recognizes localhost and RFC1918 private LAN IPv4 ranges', () => {
    expect(isPrivateLanHostname('localhost')).toBe(true);
    expect(isPrivateLanHostname('127.0.0.1')).toBe(true);
    expect(isPrivateLanHostname('::1')).toBe(true);
    expect(isPrivateLanHostname('10.0.0.1')).toBe(true);
    expect(isPrivateLanHostname('10.255.255.254')).toBe(true);
    expect(isPrivateLanHostname('172.16.0.1')).toBe(true);
    expect(isPrivateLanHostname('172.31.255.254')).toBe(true);
    expect(isPrivateLanHostname('192.168.0.10')).toBe(true);
    expect(isPrivateLanHostname('192.168.1.23')).toBe(true);

    // Boundaries & public IPs / hostnames must be rejected
    expect(isPrivateLanHostname('172.15.255.255')).toBe(false);
    expect(isPrivateLanHostname('172.32.0.1')).toBe(false);
    expect(isPrivateLanHostname('192.169.1.1')).toBe(false);
    expect(isPrivateLanHostname('11.0.0.1')).toBe(false);
    expect(isPrivateLanHostname('8.8.8.8')).toBe(false);
    expect(isPrivateLanHostname('evil.com')).toBe(false);
    expect(isPrivateLanHostname('192.168.1.23.evil.com')).toBe(false);
  });

  it('allows private LAN origins with any port when lanMode is true and rejects public origins', () => {
    const config = { lanMode: true, allowedOrigins: ['http://localhost:3000'] };

    expect(isOriginAllowed('http://localhost:3000', config)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', config)).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:4000', config)).toBe(true);
    expect(isOriginAllowed('http://192.168.1.23:3000', config)).toBe(true);
    expect(isOriginAllowed('http://10.12.4.55:8080', config)).toBe(true);
    expect(isOriginAllowed('https://172.20.10.2:3000', config)).toBe(true);

    expect(isOriginAllowed('https://evil.com', config)).toBe(false);
    expect(isOriginAllowed('http://8.8.8.8:3000', config)).toBe(false);
    expect(isOriginAllowed('http://172.32.0.1:3000', config)).toBe(false);
    expect(isOriginAllowed('http://192.168.1.23.evil.com:3000', config)).toBe(false);
    expect(isOriginAllowed('http://localhost@evil.com:3000', config)).toBe(false);
    expect(isOriginAllowed('ftp://192.168.1.23:3000', config)).toBe(false);
  });

  it('keeps strict CLIENT_ORIGIN checking when lanMode is false', () => {
    const config = {
      lanMode: false,
      allowedOrigins: ['https://tycoon-yatra.vercel.app', 'http://localhost:3000'],
    };

    expect(isOriginAllowed('https://tycoon-yatra.vercel.app', config)).toBe(true);
    expect(isOriginAllowed('http://localhost:3000', config)).toBe(true);

    // Private IPs and mismatched ports are rejected in strict mode
    expect(isOriginAllowed('http://192.168.1.23:3000', config)).toBe(false);
    expect(isOriginAllowed('http://10.0.0.5:3000', config)).toBe(false);
    expect(isOriginAllowed('http://localhost:5173', config)).toBe(false);
    expect(isOriginAllowed('https://evil.com', config)).toBe(false);
  });

  it('applies LAN CORS to Express /health while blocking public origins', async () => {
    const { httpServer, lanMode, close } = createAppServer({
      clientOrigin: 'http://localhost:3000',
      lanMode: true,
    });
    expect(lanMode).toBe(true);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });

    try {
      const address = httpServer.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected numeric port');
      }
      const base = `http://127.0.0.1:${address.port}`;

      const lanRes = await fetch(`${base}/health`, {
        headers: { Origin: 'http://192.168.1.23:3000' },
      });
      expect(lanRes.headers.get('access-control-allow-origin')).toBe('http://192.168.1.23:3000');

      const publicRes = await fetch(`${base}/health`, {
        headers: { Origin: 'https://evil.com' },
      });
      expect(publicRes.headers.get('access-control-allow-origin')).toBeNull();
    } finally {
      await close();
    }
  });
});
