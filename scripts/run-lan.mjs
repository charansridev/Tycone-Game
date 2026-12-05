import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const qrcode = require('qrcode-terminal');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const mode = process.argv[2] === 'dev' ? 'dev' : 'start';
const serverPort = process.env.PORT?.trim() || '4000';
const webPort = process.env.WEB_PORT?.trim() || '3000';

const VIRTUAL_ADAPTER_PATTERN =
  /docker|veth|br-|vbox|virtualbox|vmware|vmnet|hyper-v|vethernet|\bwsl\b|loopback|teredo|isatap|bluetooth|npcap|hamachi|tailscale|zerotier|\btun\b|\btap\b|virtual/i;
const WIFI_OR_PRIMARY_PATTERN = /wi-?fi|wlan|wireless|airport|^en0$|^en1$|^eth0$|^wlp|^enp/i;

function getLatestMtimeMs(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) return stat.mtimeMs;

  let latest = stat.mtimeMs;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') {
      continue;
    }
    const childLatest = getLatestMtimeMs(path.join(targetPath, entry.name));
    if (childLatest > latest) latest = childLatest;
  }
  return latest;
}

function needsBuild(inputs, outputFile) {
  if (!fs.existsSync(outputFile)) return true;
  const outputMtime = fs.statSync(outputFile).mtimeMs;
  return inputs.some((inputPath) => getLatestMtimeMs(inputPath) > outputMtime);
}

function runSyncCommand(args, extraEnv = {}) {
  const result = spawnSync('pnpm', args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function ensureBuilt() {
  const sharedOut = path.join(ROOT_DIR, 'packages/shared/dist/index.js');
  const serverOut = path.join(ROOT_DIR, 'apps/server/dist/index.js');
  const webOut = path.join(ROOT_DIR, 'apps/web/.next/BUILD_ID');

  const sharedStale = needsBuild(
    [
      path.join(ROOT_DIR, 'packages/shared/src'),
      path.join(ROOT_DIR, 'packages/shared/editions'),
      path.join(ROOT_DIR, 'packages/shared/package.json'),
      path.join(ROOT_DIR, 'packages/shared/tsconfig.json'),
    ],
    sharedOut,
  );

  if (sharedStale) {
    console.log('[lan] Building shared, server, and web...');
    runSyncCommand(['build']);
    return;
  }

  const serverStale = needsBuild(
    [
      sharedOut,
      path.join(ROOT_DIR, 'apps/server/src'),
      path.join(ROOT_DIR, 'apps/server/package.json'),
      path.join(ROOT_DIR, 'apps/server/tsconfig.json'),
    ],
    serverOut,
  );

  const webStale = needsBuild(
    [
      sharedOut,
      path.join(ROOT_DIR, 'apps/web/src'),
      path.join(ROOT_DIR, 'apps/web/public'),
      path.join(ROOT_DIR, 'apps/web/next.config.ts'),
      path.join(ROOT_DIR, 'apps/web/tailwind.config.ts'),
      path.join(ROOT_DIR, 'apps/web/package.json'),
      path.join(ROOT_DIR, 'apps/web/tsconfig.json'),
    ],
    webOut,
  );

  if (!serverStale && !webStale) {
    console.log('[lan] Existing build artifacts are up to date; skipping build.');
    return;
  }

  if (serverStale) {
    console.log('[lan] Rebuilding @tycoon-yatra/server...');
    runSyncCommand(['--filter', '@tycoon-yatra/server', 'build']);
  }
  if (webStale) {
    console.log('[lan] Rebuilding @tycoon-yatra/web...');
    runSyncCommand(['--filter', '@tycoon-yatra/web', 'build']);
  }
}

function isPrivateLanIp(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 192 && b === 168) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isLinkLocalIp(ip) {
  return ip.startsWith('169.254.');
}

function scoreCandidate(name, address) {
  let score = 0;
  if (WIFI_OR_PRIMARY_PATTERN.test(name)) score += 50;
  if (address.startsWith('192.168.')) score += 30;
  else if (address.startsWith('10.')) score += 20;
  else if (isPrivateLanIp(address)) score += 10;
  if (/ethernet|eth/i.test(name)) score += 15;
  return score;
}

function detectLanIps() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list || VIRTUAL_ADAPTER_PATTERN.test(name)) continue;

    for (const info of list) {
      const family = typeof info.family === 'number' ? `IPv${info.family}` : info.family;
      if (family !== 'IPv4' || info.internal || isLinkLocalIp(info.address)) continue;
      if (!isPrivateLanIp(info.address)) continue;

      candidates.push({
        name,
        address: info.address,
        score: scoreCandidate(name, info.address),
      });
    }
  }

  // Deduplicate by IPv4 address keeping highest-scored interface entry
  const byIp = new Map();
  for (const c of candidates) {
    const existing = byIp.get(c.address);
    if (!existing || c.score > existing.score) {
      byIp.set(c.address, c);
    }
  }

  return Array.from(byIp.values()).sort((a, b) => b.score - a.score);
}

function prefixStream(stream, label) {
  let remainder = '';
  stream.on('data', (chunk) => {
    remainder += chunk.toString();
    const lines = remainder.split(/\r?\n/);
    remainder = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim().length > 0) {
        console.log(`[${label}] ${line}`);
      }
    }
  });
  stream.on('end', () => {
    if (remainder.trim().length > 0) {
      console.log(`[${label}] ${remainder}`);
    }
  });
}

async function waitForUrl(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {
      // Wait for startup
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

function killProcessTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function main() {
  if (mode === 'start') {
    ensureBuilt();
  }

  const sharedEnv = {
    ...process.env,
    PORT: serverPort,
    HOST: '0.0.0.0',
    LAN_MODE: 'true',
    NEXT_PUBLIC_SERVER_PORT: serverPort,
  };

  const serverArgs =
    mode === 'dev'
      ? ['--filter', '@tycoon-yatra/server', 'dev']
      : ['--filter', '@tycoon-yatra/server', 'start'];

  const webArgs =
    webPort === '3000'
      ? ['--filter', '@tycoon-yatra/web', mode === 'dev' ? 'dev' : 'start']
      : [
          '--filter',
          '@tycoon-yatra/web',
          'exec',
          'next',
          mode === 'dev' ? 'dev' : 'start',
          '-H',
          '0.0.0.0',
          '-p',
          webPort,
        ];

  const serverProc = spawn('pnpm', serverArgs, {
    cwd: ROOT_DIR,
    shell: process.platform === 'win32',
    env: sharedEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const webProc = spawn('pnpm', webArgs, {
    cwd: ROOT_DIR,
    shell: process.platform === 'win32',
    env: sharedEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  prefixStream(serverProc.stdout, 'server');
  prefixStream(serverProc.stderr, 'server');
  prefixStream(webProc.stdout, 'web');
  prefixStream(webProc.stderr, 'web');

  let shuttingDown = false;
  const shutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[lan] Stopping server and web app...');
    killProcessTree(webProc);
    killProcessTree(serverProc);
    process.exit(exitCode);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  for (const [label, proc] of [
    ['server', serverProc],
    ['web', webProc],
  ]) {
    proc.on('exit', (code) => {
      if (!shuttingDown) {
        console.error(`[lan] ${label} exited unexpectedly with code ${code ?? 1}.`);
        shutdown(code ?? 1);
      }
    });
  }

  const [serverReady, webReady] = await Promise.all([
    waitForUrl(`http://127.0.0.1:${serverPort}/health`),
    waitForUrl(`http://127.0.0.1:${webPort}`),
  ]);

  if (!serverReady || !webReady) {
    console.warn('[lan] Warning: timed out waiting for readiness check; check logs above.');
  }

  const lanIps = detectLanIps();
  const primary = lanIps[0];

  console.log('\n======================================================================');
  if (primary) {
    const primaryUrl = `http://${primary.address}:${webPort}`;
    console.log(
      `Tycoon Yatra is running!  Share this link with friends on your Wi-Fi:  ${primaryUrl}`,
    );
    console.log(
      `Game server listening on: http://${primary.address}:${serverPort} (LAN_MODE=true)`,
    );
    console.log(`Local browser URL:        http://localhost:${webPort}`);

    if (lanIps.length > 1) {
      console.log('\nAll detected LAN addresses:');
      lanIps.forEach((item, idx) => {
        const tag = idx === 0 ? ' (most likely)' : '';
        console.log(`  - http://${item.address}:${webPort}  [${item.name}]${tag}`);
      });
    }

    console.log('\nScan QR code on a phone on the same Wi-Fi:\n');
    qrcode.generate(primaryUrl, { small: true }, (qr) => {
      console.log(qr);
    });
  } else {
    console.log(
      `Tycoon Yatra is running locally at http://localhost:${webPort} (API port ${serverPort}).`,
    );
    console.log(
      'No private LAN IPv4 adapter was detected automatically. Connect to Wi-Fi/hotspot and check your local IP manually.',
    );
  }
  console.log('Press Ctrl+C to stop both servers.');
  console.log('======================================================================\n');
}

void main();
