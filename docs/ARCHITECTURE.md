# Tycoon Yatra — Architecture

## Monorepo Layout

- `packages/shared`: Pure TypeScript types, Zod schemas, edition data, and deterministic rules engine (`reduce(state, action, ctx) => { state, events }`). Zero Node/browser/socket dependencies.
- `apps/server`: Express (`/health`) + Socket.IO server managing rooms via a `RoomStore` interface, session reconnection tokens, timers, and bot runners.
- `apps/web`: Next.js App Router + Tailwind CSS frontend consuming `@tycoon-yatra/shared` and rendering the board, animations, and multiplayer UI.

## Key Principles

1. **Server-authoritative:** Clients only submit typed intents. The server validates every payload with Zod, runs the shared reducer using a seeded PRNG, and broadcasts state updates + animation events.
2. **Data-driven Editions:** Boards, color groups, prices, and Surprise/Lucky Bag card decks live in validated JSON files inside `packages/shared`.
3. **Swappable Room Store:** Server rooms live behind `RoomStore` in memory for single-instance deployment (Render) and can later move to Redis/Postgres without touching game logic.
