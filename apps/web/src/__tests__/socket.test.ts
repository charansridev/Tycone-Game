import { describe, expect, it } from 'vitest';
import {
  isLanModeConnection,
  isLocalHostname,
  isPrivateNetworkHostname,
  resolveServerUrl,
  resolveShareOrigin,
} from '../lib/socket';

describe('web server URL resolution', () => {
  it('uses NEXT_PUBLIC_SERVER_URL verbatim when set', () => {
    expect(
      resolveServerUrl({
        envUrl: 'https://tycoon-yatra-server.onrender.com',
        location: { protocol: 'https:', hostname: 'tycoon-yatra.vercel.app' },
      }),
    ).toBe('https://tycoon-yatra-server.onrender.com');
  });

  it('defaults to the loaded page hostname on port 4000 when env var is not set', () => {
    expect(
      resolveServerUrl({
        envUrl: undefined,
        location: { protocol: 'http:', hostname: '192.168.1.23' },
      }),
    ).toBe('http://192.168.1.23:4000');

    expect(
      resolveServerUrl({
        envUrl: '   ',
        location: { protocol: 'http:', hostname: '10.0.0.8' },
      }),
    ).toBe('http://10.0.0.8:4000');

    expect(
      resolveServerUrl({
        envUrl: undefined,
        location: { protocol: 'http:', hostname: 'localhost' },
      }),
    ).toBe('http://localhost:4000');
  });

  it('preserves https protocol and handles IPv6 hostnames cleanly', () => {
    expect(
      resolveServerUrl({
        location: { protocol: 'https:', hostname: 'my-host.local' },
      }),
    ).toBe('https://my-host.local:4000');

    expect(
      resolveServerUrl({
        location: { protocol: 'http:', hostname: '::1' },
      }),
    ).toBe('http://[::1]:4000');
  });

  it('falls back to http://localhost:4000 when window location is unavailable', () => {
    expect(resolveServerUrl({ envUrl: undefined, location: undefined })).toBe(
      'http://localhost:4000',
    );
  });

  it('detects localhost vs private LAN hostnames', () => {
    expect(isLocalHostname('localhost')).toBe(true);
    expect(isLocalHostname('127.0.0.1')).toBe(true);
    expect(isLocalHostname('192.168.1.23')).toBe(false);

    expect(isPrivateNetworkHostname('192.168.1.23')).toBe(true);
    expect(isPrivateNetworkHostname('10.0.0.5')).toBe(true);
    expect(isPrivateNetworkHostname('172.20.10.2')).toBe(true);
    expect(isPrivateNetworkHostname('my-laptop.local')).toBe(true);
    expect(isPrivateNetworkHostname('8.8.8.8')).toBe(false);

    expect(isLanModeConnection('http://192.168.1.23:4000')).toBe(true);
    expect(isLanModeConnection('https://tycoon-yatra.onrender.com')).toBe(false);
  });

  it('resolves LAN invite share origins even when host opened localhost', () => {
    expect(
      resolveShareOrigin({
        currentOrigin: 'http://localhost:3000',
        currentHostname: 'localhost',
        currentProtocol: 'http:',
        currentPort: '3000',
        lanIp: '10.1.0.62',
      }),
    ).toBe('http://10.1.0.62:3000');

    expect(
      resolveShareOrigin({
        currentOrigin: 'http://10.1.0.62:3000',
        currentHostname: '10.1.0.62',
        currentProtocol: 'http:',
        currentPort: '3000',
        lanIp: '192.168.1.99',
      }),
    ).toBe('http://10.1.0.62:3000');

    expect(
      resolveShareOrigin({
        currentOrigin: 'http://localhost:3000',
        currentHostname: 'localhost',
        currentProtocol: 'http:',
        currentPort: '3000',
        lanIp: null,
      }),
    ).toBe('http://localhost:3000');
  });
});
