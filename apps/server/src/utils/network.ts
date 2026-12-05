import os from 'node:os';

const VIRTUAL_ADAPTER_PATTERN =
  /docker|veth|br-|vbox|virtualbox|vmware|vmnet|hyper-v|vethernet|\bwsl\b|loopback|teredo|isatap|bluetooth|npcap|hamachi|tailscale|zerotier|\btun\b|\btap\b|virtual/i;
const WIFI_OR_PRIMARY_PATTERN = /wi-?fi|wlan|wireless|airport|^en0$|^en1$|^eth0$|^wlp|^enp/i;

function isPrivateLanIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const a = parts[0] ?? -1;
  const b = parts[1] ?? -1;
  if (a === 192 && b === 168) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function scoreInterface(name: string, address: string): number {
  let score = 0;
  if (WIFI_OR_PRIMARY_PATTERN.test(name)) score += 50;
  if (address.startsWith('192.168.')) score += 30;
  else if (address.startsWith('10.')) score += 20;
  else if (isPrivateLanIpv4(address)) score += 10;
  if (/ethernet|eth/i.test(name)) score += 15;
  return score;
}

export function detectServerLanIps(): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ address: string; score: number }> = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list || VIRTUAL_ADAPTER_PATTERN.test(name)) continue;

    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      if (!isPrivateLanIpv4(info.address)) continue;

      candidates.push({
        address: info.address,
        score: scoreInterface(name, info.address),
      });
    }
  }

  const byIp = new Map<string, number>();
  for (const c of candidates) {
    const existing = byIp.get(c.address);
    if (existing === undefined || c.score > existing) {
      byIp.set(c.address, c.score);
    }
  }

  return Array.from(byIp.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([address]) => address);
}
