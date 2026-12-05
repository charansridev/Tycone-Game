# Tycoon Yatra

A playful, browser-based, real-time multiplayer world-tour property-trading board game built with Next.js, Express, Socket.IO, and a pure deterministic TypeScript rules engine.

## Workspace Structure

- `packages/shared` — Shared types, Zod schemas, board editions, and deterministic rules engine
- `apps/server` — Authoritative Node.js + Express + Socket.IO multiplayer server
- `apps/web` — Next.js App Router + Tailwind CSS frontend
- `docs` — Rules, architecture, credits, and deployment guides

## Quick Start

```bash
pnpm install
pnpm --filter @tycoon-yatra/shared build
pnpm dev
```

- Web: `http://localhost:3000`
- Server health: `http://localhost:4000/health`

## Scripts

- `pnpm build` — Build shared package, server, and web app
- `pnpm test` — Run all Vitest suites
- `pnpm lint` — Run ESLint across all packages
- `pnpm typecheck` — Run TypeScript typechecking across all packages
- `pnpm format:check` — Verify Prettier formatting
