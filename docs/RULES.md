# Tycoon Yatra — Rules Reference

This document records the authoritative game rules and edge-case decisions implemented by the pure rules engine in `packages/shared`.

## Core Setup

- **Players:** 2 to 8 players (human or bot).
- **Starting Cash:** `$1500` default (configurable in lobby; edition overrides display symbol such as `₹`).
- **Board:** 40 tiles arranged clockwise (`0` = Start through `39`).
- **Turn Order:** Randomized on match start by default (configurable).

## Turn Flow

- Roll two 6-sided dice. Move clockwise by the sum.
- Passing **Start** pays the Boarding Pass bonus (`$200` default); landing directly on **Start** awards an extra `$100` landing bonus (`$300` total by default).
- **Doubles:** Grants another roll after resolving the landing. Three consecutive doubles in one turn sends the player immediately to **Time-Out** without moving for the third roll and without collecting Start bonus.
- Before and after rolling (when not resolving a forced debt/auction), the active player may build Homestays/Grand Palaces, sell buildings, mortgage/unmortgage properties, or propose trades.

## Edge-Case Decisions

- **Auction tie / leaving:** Open ascending auction starting at `$1`, minimum raise `$1`, 10-second reset timer. Disconnected or bankrupt players' active bids are withdrawn; if all remaining players pass, the property stays unowned in the bank.
- **Mortgage & Unmortgage:** Mortgage pays `Math.floor(price * 0.5)`. Unmortgaging costs `mortgageValue + Math.ceil(mortgageValue * 0.1)` (10% rounded up). No property in a country group with buildings may be mortgaged.
- **Debt & Bankruptcy:** If a player owes cash they cannot immediately pay, they enter `AWAIT_DEBT_RESOLUTION` and may sell buildings, mortgage properties, or trade to raise cash, or declare bankruptcy.
  - On bankruptcy, any owned buildings are liquidated at 50% first (returning Homestays/Grand Palaces to the bank supply).
  - Bankruptcy to a **player creditor**: transfers all cash, properties (still mortgaged; creditor immediately pays the 10% mortgage transfer fee — or enters debt resolution if short), and get-out cards to the creditor.
  - Bankruptcy to the **bank**: clears mortgages, returns properties to unowned, and immediately auctions each returned property in tile order.
  - Multi-player card fees (`COLLECT_FROM_ALL`): opponents who can pay do so immediately; any opponents short on cash enter sequential debt resolution before the turn resumes.
- **Time-Out exits:** Players in Time-Out can pay `$50` (before rolling or right at the end of the turn they enter Time-Out), use a Get-Out-of-Time-Out card, or roll for doubles (up to 3 attempts; on the 3rd failed roll they pay `$50` and move by that roll). Rolling doubles to exit moves the player and does NOT grant an extra roll.
- **Round / Time Limit:** When `roundLimit > 0` and the round cap completes, the winner is the active player with the highest net worth (cash + property list prices for unmortgaged / 50% for mortgaged + 100% of building purchase value).
