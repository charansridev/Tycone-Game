import { io, type Socket } from 'socket.io-client';

export interface ServerUrlLocation {
  protocol: string;
  hostname: string;
}

export interface ResolveServerUrlOptions {
  envUrl?: string;
  serverPort?: string;
  location?: ServerUrlLocation;
}

export const DEFAULT_SERVER_PORT = '4000';

export const LAN_CONNECTION_CAUSES = [
  'Firewall blocking port 4000 (or 3000) on the host computer',
  'Devices not connected to the same Wi-Fi network or hotspot',
  'Router "client isolation" or "AP isolation" turned on',
  'VPN active on the host or a player device',
] as const;

export function isLocalHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

export function isPrivateNetworkHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (normalized.endsWith('.local')) return true;

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(normalized);
  if (!ipv4Match) return false;

  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function formatHostForUrl(hostname: string): string {
  if (hostname.includes(':') && !hostname.startsWith('[')) {
    return `[${hostname}]`;
  }
  return hostname;
}

export function resolveServerUrl(options: ResolveServerUrlOptions = {}): string {
  const configured = options.envUrl?.trim();
  if (configured) {
    return configured;
  }

  const loc =
    options.location ??
    (typeof window !== 'undefined'
      ? { protocol: window.location.protocol, hostname: window.location.hostname }
      : undefined);

  if (loc?.hostname) {
    const protocol = loc.protocol === 'https:' ? 'https:' : 'http:';
    const port =
      options.serverPort?.trim() ||
      process.env.NEXT_PUBLIC_SERVER_PORT?.trim() ||
      DEFAULT_SERVER_PORT;
    return `${protocol}//${formatHostForUrl(loc.hostname)}:${port}`;
  }

  return `http://localhost:${DEFAULT_SERVER_PORT}`;
}

export function getServerUrl(): string {
  return resolveServerUrl({ envUrl: process.env.NEXT_PUBLIC_SERVER_URL });
}

export function isLanModeConnection(serverUrl: string = getServerUrl()): boolean {
  try {
    const parsed = new URL(serverUrl);
    if (isPrivateNetworkHostname(parsed.hostname)) {
      return true;
    }
  } catch {
    // Ignore malformed URL
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (!isLocalHostname(host) && !process.env.NEXT_PUBLIC_SERVER_URL?.trim()) {
      return true;
    }
    return isPrivateNetworkHostname(host);
  }

  return false;
}

export interface ResolveShareOriginOptions {
  currentOrigin?: string;
  currentHostname?: string;
  currentProtocol?: string;
  currentPort?: string;
  lanIp?: string | null;
}

export function resolveShareOrigin(options: ResolveShareOriginOptions = {}): string {
  const host = options.currentHostname?.trim();
  const origin = options.currentOrigin?.trim();
  const lanIp = options.lanIp?.trim();

  if (host && !isLocalHostname(host) && origin) {
    return origin;
  }

  if (lanIp) {
    const protocol = options.currentProtocol === 'https:' ? 'https:' : 'http:';
    const portSuffix = options.currentPort ? `:${options.currentPort}` : '';
    return `${protocol}//${formatHostForUrl(lanIp)}${portSuffix}`;
  }

  return origin || 'http://localhost:3000';
}

export interface ServerLanInfo {
  lanMode: boolean;
  lanIp: string | null;
}

export async function fetchServerLanInfo(): Promise<ServerLanInfo> {
  try {
    const res = await fetch(`${getServerUrl()}/health`, { cache: 'no-store' });
    if (!res.ok) return { lanMode: false, lanIp: null };
    const data = (await res.json()) as { lanMode?: boolean; lanIps?: string[] };
    const lanMode = Boolean(data.lanMode);
    const lanIp = lanMode && Array.isArray(data.lanIps) ? (data.lanIps[0] ?? null) : null;
    return { lanMode, lanIp };
  } catch {
    return { lanMode: false, lanIp: null };
  }
}

export function createGameSocket(): Socket {
  return io(getServerUrl(), {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
  });
}

export interface AckResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export function emitAck<T = unknown>(
  socket: Socket,
  event: string,
  payload?: unknown,
): Promise<AckResult<T>> {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, (res: AckResult<T>) => {
        resolve(res);
      });
    } else {
      socket.emit(event, payload, (res: AckResult<T>) => {
        resolve(res);
      });
    }
  });
}
