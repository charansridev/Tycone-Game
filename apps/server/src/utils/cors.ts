export interface CorsOriginConfig {
  lanMode: boolean;
  allowedOrigins: string[];
}

export function isLanModeEnabled(rawValue: string | undefined = process.env.LAN_MODE): boolean {
  return rawValue?.trim().toLowerCase() === 'true';
}

export function parseAllowedOrigins(rawClientOrigin: string): string[] {
  return rawClientOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isPrivateLanHostname(rawHostname: string): boolean {
  const trimmed = rawHostname.trim().toLowerCase();
  const normalized =
    trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;

  if (normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1') {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(normalized);
  if (!ipv4Match) return false;

  const octets = ipv4Match.slice(1, 5);
  const parsed = octets.map((part) => Number(part));
  for (let i = 0; i < 4; i++) {
    const val = parsed[i];
    if (val === undefined || !Number.isInteger(val) || val < 0 || val > 255) {
      return false;
    }
    if (String(val) !== octets[i]) {
      return false;
    }
  }

  const a = parsed[0] ?? -1;
  const b = parsed[1] ?? -1;

  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;

  return false;
}

export function isOriginAllowed(origin: string | undefined, config: CorsOriginConfig): boolean {
  if (!origin) return true;
  if (config.allowedOrigins.includes('*')) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  if (!config.lanMode) return false;

  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    return isPrivateLanHostname(url.hostname);
  } catch {
    return false;
  }
}

export function createCorsOriginDelegate(config: CorsOriginConfig) {
  return (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void,
  ): void => {
    callback(null, isOriginAllowed(origin, config));
  };
}
