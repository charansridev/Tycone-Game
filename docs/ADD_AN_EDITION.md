# Adding a New Edition

Tycoon Yatra boards are data-driven JSON files stored in `packages/shared/editions/`. You do not need to modify the rules engine to ship a new board!

## 1. Create the JSON file

Create `packages/shared/editions/<edition-id>.json` with these top-level fields:

- `id`: unique kebab-case identifier (e.g., `"india"`, `"europe"`)
- `name`: display name
- `description`: short one-line summary shown in the lobby edition picker
- `currencySymbol`: currency glyph (`"$"`, `"₹"`, `"€"`, etc.)
- `theme`: `{ "boardBg": "#...", "centerBg": "#...", "accentColor": "#..." }`
- `groups`: 8 ordered tiers `{ "id", "name", "flag", "color", "houseCost" }` (`houseCost`: 50 for tiers 1–2, 100 for 3–4, 150 for 5–6, 200 for 7–8)
- `tiles`: **40 tiles** indexed `0` through `39`:
  - `0`: `start`
  - `10`: `timeout`
  - `20`: `holiday`
  - `30`: `go_to_timeout`
  - `4` and `38`: `tax` (with `taxAmount`)
  - `5, 15, 25, 35`: `airport` (with `price`)
  - `12, 28`: `utility` (with `price`)
  - `7, 22, 36`: `surprise`
  - `2, 17, 33`: `lucky_bag`
  - Remaining 22 indices: `city` (with `groupId`, `price`, and optional `icon`; `rentTable` is automatically derived if omitted)
- `surpriseCards`: 16 card definitions (`GAIN`, `LOSE`, `MOVE_TO`, `MOVE_BACK`, `GO_TO_TIMEOUT`, `JAIL_FREE`, `COLLECT_FROM_ALL`, `PAY_ALL`, `REPAIRS`, `NEAREST_AIRPORT`, `NEAREST_UTILITY`)
- `luckyBagCards`: 16 card definitions

## 2. Validate and sync

Run from the repo root:

```bash
pnpm edition:validate
pnpm edition:sync
pnpm test
```

The validator ensures:

- Exactly 40 ordered tiles and required tile type counts
- Valid group references and monotonic price ladder across tiers
- Strictly increasing rent tables
- 16 Surprise + 16 Lucky Bag cards with unique IDs
- Originality check (no forbidden third-party terms)
