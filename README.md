# Tycoon Yatra

A playful, browser-based, real-time multiplayer world-tour property-trading board game for 2–8 travelers (friends via private room code, public Quick Play, or optional AI bots). Built with Next.js, Express, Socket.IO, and a pure deterministic TypeScript rules engine.

## Features

- **Pure Deterministic Rules Engine (`packages/shared`):** Seeded PRNG, 40-tile board, doubles & 3-doubles Time-Out, Start bonus, Homestays & Grand Palaces with even-build & limited bank supply, ascending 10s auctions, mortgages, multi-asset trading, debt resolution & bankruptcy, 11 card effect types, and 17 host-configurable rules.
- **7 Playable Editions:**
  - **World Tour (`$`)** — Nepal, Vietnam, Brazil, India, Italy, Türkiye, Japan, UAE
  - **India Edition (`₹`)** — Meghalaya, Kerala, Tamil Nadu, Rajasthan, Punjab, Karnataka, Goa, Maharashtra (with railway junctions & chai breaks)
  - **Europe Edition (`€`)** — Portugal, Greece, Czechia, Poland, Netherlands, Spain, France, Switzerland
  - **Asia Edition (`$`)** — Nepal, Thailand, Indonesia, India, South Korea, Singapore, Japan, UAE
  - **Americas Edition (`$`)** — Peru, Colombia, Mexico, Chile, Brazil, Argentina, Canada, United States
  - **Africa & Oceania (`$`)** — Ghana, Kenya, Morocco, Egypt, South Africa, Fiji, New Zealand, Australia
  - **Mix-It-Up (`$`)** — Dynamically draws 8 countries per match ordered by prestige score
- **Multiplayer & Bots (`apps/server`):** Authoritative Socket.IO server with Zod payload validation, per-socket rate limiting, session-token reconnection, turn & auction timers, spectators, profanity-filtered chat, emoji reactions, and Easy/Medium/Hard bots.
- **Responsive Cartoon UI (`apps/web`):** Light & dark mode, optional 3D CSS board tilt, hopping mascot tokens, tumbling dice, floating cash popups, procedural Web Audio SFX, property & trade modals, and end-game leaderboard with net-worth sparklines.

## Workspace Structure

```text
/apps/web        Next.js (App Router) + TypeScript + Tailwind CSS -> Vercel
/apps/server     Node.js + Express (/health) + Socket.IO         -> Render
/packages/shared Pure TS engine, editions JSON, Zod schemas      -> Shared
/docs            RULES.md, ARCHITECTURE.md, ADD_AN_EDITION.md, DEPLOY.md, CREDITS.md
```

## Quick Start

```bash
pnpm install
pnpm edition:sync
pnpm dev
```

- **Web:** `http://localhost:3000`
- **Server Health:** `http://localhost:4000/health`

## Scripts

- `pnpm dev:lan` / `pnpm start:lan` — Run server + web together for local Wi-Fi / hotspot multiplayer with a terminal QR code
- `pnpm build` — Build `@tycoon-yatra/shared`, `@tycoon-yatra/server`, and `@tycoon-yatra/web`
- `pnpm test` — Run all Vitest suites (including 1,000-game fuzz test and Socket.IO integration tests)
- `pnpm --filter @tycoon-yatra/web test:e2e` — Run Playwright two-player browser smoke test
- `pnpm edition:validate` — Validate all JSON board editions in `packages/shared/editions/`
- `pnpm lint` / `pnpm typecheck` / `pnpm format:check` — Static verification

## Play on your local network

Want to host Tycoon Yatra on your laptop so friends on the same Wi-Fi or phone hotspot can join from their phones? Run:

```bash
pnpm start:lan
```

It prints your local network link and a scannable QR code in the terminal. See [LAN Play Guide](docs/LAN.md) for firewall setup, hotspot tips, and troubleshooting.

## Documentation

- [Rules Reference](docs/RULES.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Adding an Edition](docs/ADD_AN_EDITION.md)
- [LAN Play Guide](docs/LAN.md)
- [Deployment Guide (Render + Vercel)](docs/DEPLOY.md)
- [Credits & Licenses](docs/CREDITS.md)
