# Playing Tycoon Yatra on Your Local Network (LAN Mode)

> [!WARNING]
> **Trusted networks only:** `LAN_MODE=true` allows browser connections from private network ranges (`10.x.x.x`, `172.16.x.x–172.31.x.x`, `192.168.x.x`) on any port. Use LAN mode **only** on trusted home Wi-Fi networks or personal hotspots — never enable `LAN_MODE=true` on public Wi-Fi or in cloud deployments (`render.yaml` / `vercel.json` keep `LAN_MODE` disabled by default).

LAN mode runs both the Next.js web app (port `3000`) and the Express + Socket.IO game server (port `4000`) on your machine (`0.0.0.0`) so friends on the same Wi-Fi or hotspot can join directly from their phones or laptops without deploying anything.

---

## 1. One-Command Start

Make sure you have installed dependencies once:

```bash
pnpm install
pnpm edition:sync
```

> **Note:** Make sure `NEXT_PUBLIC_SERVER_URL` is **not** set in `apps/web/.env.local` when hosting on LAN. When unset, the web app automatically connects to `<the hostname in the browser bar>:4000`, so no rebuild is needed if your IP address changes.

Start the game in production LAN mode:

```bash
pnpm start:lan
```

Or run with hot reload during development:

```bash
pnpm dev:lan
```

`pnpm start:lan` will:

1. Build `@tycoon-yatra/shared`, `@tycoon-yatra/server`, and `@tycoon-yatra/web` (skipping the build if the existing outputs are already up to date).
2. Start the server on `0.0.0.0:4000` with `LAN_MODE=true` and Next.js on `0.0.0.0:3000`.
3. Detect your machine's local Wi-Fi/Ethernet IPv4 address (skipping common virtual adapters such as Docker, VirtualBox, VMware, Hyper-V, and WSL), print the shareable URL (and all candidates if multiple adapters are active), and print a QR code right in your terminal.

Friends open the printed URL (for example `http://192.168.1.23:3000`) or scan the terminal QR code, enter their name & color, and join your room code.

---

## 2. Finding Your Local IP Manually

If multiple IPs are shown or you want to verify your adapter address manually:

- **Windows (PowerShell or Command Prompt):**
  ```powershell
  ipconfig
  ```
  Look under **Wireless LAN adapter Wi-Fi** (or **Ethernet adapter**) for **IPv4 Address** (usually `192.168.x.x` or `10.x.x.x`).
- **macOS:**
  ```bash
  ipconfig getifaddr en0
  ```
  (Use `en1` if on a secondary interface, or check **System Settings → Network → Wi-Fi → Details... → TCP/IP**.)
- **Linux:**
  ```bash
  hostname -I
  ```
  Or check `ip -4 addr show` for your active `wlan0` / `wlp*` / `eth0` interface.

---

## 3. Allowing Ports Through the Firewall

If you can open `http://localhost:3000` on the host machine, but friends on their phones get a timeout or "Cannot reach LAN server" error, your firewall is usually blocking inbound traffic on ports `3000` or `4000`.

### Windows (PowerShell as Administrator)

Run these two commands in an elevated PowerShell window to allow inbound connections on private networks:

```powershell
New-NetFirewallRule -DisplayName "Tycoon Yatra Web (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "Tycoon Yatra Server (4000)" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private
```

- Make sure your Windows Wi-Fi network is set to **Private** (**Settings → Network & internet → Wi-Fi → Properties → Network profile type: Private**). Rules scoped to `Private` do not apply when Windows marks a network as `Public`.
- To remove the rules later:
  ```powershell
  Remove-NetFirewallRule -DisplayName "Tycoon Yatra Web (3000)"
  Remove-NetFirewallRule -DisplayName "Tycoon Yatra Server (4000)"
  ```

### macOS

- When macOS Application Firewall is enabled, macOS prompts automatically the first time Node listens on the network:
  > _"Do you want the application 'node' to accept incoming network connections?"_
- Click **Allow**.
- If you previously clicked Deny, update it in **System Settings → Network → Firewall → Options...**, set `node` to **Allow incoming connections**, and restart `pnpm start:lan`.

### Linux (`ufw` / `firewalld`)

```bash
# Ubuntu / Debian (ufw)
sudo ufw allow 3000/tcp
sudo ufw allow 4000/tcp

# Fedora / RHEL (firewalld)
sudo firewall-cmd --add-port=3000/tcp --add-port=4000/tcp
```

---

## 4. Using a Phone Hotspot (Bypassing Router Client Isolation)

Many public, office, hotel, or campus Wi-Fi networks enable **AP Isolation** / **Client Isolation**, which prevents devices on the same Wi-Fi from talking to each other even when the firewall is open.

If friends cannot reach your laptop on Wi-Fi:

1. Turn on **Personal Hotspot / Mobile Hotspot** on a phone.
2. Connect the host laptop and all players' phones/laptops to that hotspot.
3. Restart `pnpm start:lan` so it detects the new hotspot IP address (often `192.168.x.x` or `172.20.10.x` on iPhone) and share the new URL/QR code.

_(Playing on LAN over a phone hotspot uses zero cellular internet data once pages are served locally, though iOS/Android keep hotspot active seamlessly.)_

---

## 5. Playing with Remote Friends (Tailscale or Cloudflare Tunnel)

LAN mode runs **two separate servers** locally: the Next.js web app on port `3000` and the Express/Socket.IO server on port `4000`. To play with friends outside your house, **both** the web app and the game server must be reachable (or combined behind a single reverse proxy).

### Option A: Tailscale (Simplest for a small friend group)

1. Install Tailscale on your laptop and your friends' devices and join the same Tailnet (or share the node).
2. Because Tailscale IPs (`100.64.0.0/10`) are outside standard `192.168/10/172.16` LAN ranges, explicitly allow your Tailscale origin via `CLIENT_ORIGIN`:
   ```bash
   CLIENT_ORIGIN="http://100.x.y.z:3000" pnpm start:lan
   ```
3. Friends open `http://100.x.y.z:3000` — the web app automatically connects Socket.IO to `http://100.x.y.z:4000`.

### Option B: Cloudflare Tunnel (`cloudflared`)

If you use Quick Tunnels without a reverse proxy, you need two tunnels and one extra build step so the browser knows the public server URL:

1. Tunnel port `4000`: `cloudflared tunnel --url http://localhost:4000` → note `https://<api-tunnel>.trycloudflare.com`.
2. Tunnel port `3000`: `cloudflared tunnel --url http://localhost:3000` → note `https://<web-tunnel>.trycloudflare.com`.
3. Rebuild & run with explicit origins (`LAN_MODE` stays `false`):
   ```bash
   NEXT_PUBLIC_SERVER_URL="https://<api-tunnel>.trycloudflare.com" pnpm --filter @tycoon-yatra/web build
   CLIENT_ORIGIN="https://<web-tunnel>.trycloudflare.com" PORT=4000 pnpm --filter @tycoon-yatra/server start
   pnpm --filter @tycoon-yatra/web start
   ```

_(Alternatively, put Caddy or Nginx in front of both ports so `/socket.io` and `/health` route to `127.0.0.1:4000` and `/` routes to `127.0.0.1:3000`, set `NEXT_PUBLIC_SERVER_URL` to your single tunnel URL, and expose just one tunnel.)_

---

## 6. Troubleshooting

| Symptom                                                                               | Likely Cause                                                                                      | Fix                                                                                                                                                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page loads on phone (`:3000`), but shows **"Trying to reach LAN server at ...:4000"** | Firewall allows port `3000` (or only Next) but blocks port `4000`, or `CLIENT_ORIGIN` blocked it  | Open TCP port `4000` in the firewall (Section 3) and make sure you launched with `pnpm start:lan` (which sets `LAN_MODE=true`).                                     |
| Friend's phone spins forever and never loads `:3000`                                  | Windows/macOS/Linux firewall blocking port `3000`, wrong IP selected, or different Wi-Fi networks | Allow port `3000`, check both devices are on the same SSID (not guest Wi-Fi vs main Wi-Fi), or try another IP printed by `pnpm start:lan`.                          |
| Devices are on the same Wi-Fi, firewall is open, still unreachable                    | Router has **AP Isolation / Client Isolation** enabled, or a **VPN** is active on host/phone      | Disconnect any VPN, or switch everyone to a **phone hotspot** (Section 4).                                                                                          |
| Copy button does nothing on `http://192.168.x.x:3000`                                 | Browsers restrict `navigator.clipboard` on non-HTTPS origins                                      | Use the **Invite friends** box on the room lobby screen (it includes an automatic `execCommand('copy')` fallback) or tap the URL field to select and copy manually. |
| Browser still tries to connect to `localhost:4000` from a friend's phone              | `NEXT_PUBLIC_SERVER_URL=http://localhost:4000` was baked into `.next` during build                | Remove `NEXT_PUBLIC_SERVER_URL` from `apps/web/.env.local` (or shell env), delete `apps/web/.next`, and re-run `pnpm start:lan`.                                    |
| Console/server error shows CORS rejection                                             | Accessing via Tailscale/custom domain without `LAN_MODE` coverage                                 | Pass `CLIENT_ORIGIN="http://<address-in-browser>:3000"` when starting the server.                                                                                   |
