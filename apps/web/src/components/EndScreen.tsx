'use client';

import { calculateNetWorth, type GameState } from '@tycoon-yatra/shared';
import { PlayerBadge } from './PlayerBadge';

interface EndScreenProps {
  state: GameState;
  isHost: boolean;
  onRematch: () => void;
  onLeave: () => void;
}

const CONFETTI_COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6'];

export function EndScreen({ state, isHost, onRematch, onLeave }: EndScreenProps) {
  const winner = state.winnerId ? state.players[state.winnerId] : undefined;
  const sym = state.edition.currencySymbol;

  const sortedPlayers = Object.values(state.players)
    .map((p) => ({
      player: p,
      netWorth: p.bankrupt ? 0 : calculateNetWorth(state, p.id),
    }))
    .sort((a, b) => b.netWorth - a.netWorth);

  // Most-landed tile
  let topTileName = '—';
  let topLandCount = 0;
  for (const [idxStr, count] of Object.entries(state.tileLandCounts)) {
    if (count > topLandCount) {
      topLandCount = count;
      topTileName = state.edition.tiles[Number(idxStr)]?.name ?? '—';
    }
  }

  return (
    <div className="relative mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      {/* Decorative Confetti */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {Array.from({ length: 18 }).map((_, i) => (
          <span
            key={i}
            className="animate-confetti absolute top-0 h-3 w-2 rounded-sm"
            style={{
              left: `${(i * 19) % 100}%`,
              backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 7) * 0.35}s`,
            }}
          />
        ))}
      </div>

      <div className="relative rounded-3xl border-4 border-amber-400 bg-white p-6 text-center shadow-2xl dark:border-amber-500 dark:bg-slate-900">
        <p className="text-xs font-extrabold uppercase tracking-widest text-amber-600 dark:text-amber-400">
          {state.winReason === 'ROUND_LIMIT' ? 'Round Limit Reached' : 'Last Traveler Standing'}
        </p>
        <div className="mt-3 flex justify-center">
          {winner ? (
            <PlayerBadge name={winner.name} color={winner.color} size="lg" />
          ) : (
            <span className="text-4xl" aria-hidden="true">
              🏆
            </span>
          )}
        </div>
        <h1 className="mt-2 text-3xl font-black text-slate-900 dark:text-white">
          {winner ? `${winner.name} Wins!` : 'Match Complete'}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Rounds played: {state.roundNumber} · Hottest stop: <strong>{topTileName}</strong> (
          {topLandCount} visits)
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {isHost && (
            <button
              type="button"
              onClick={onRematch}
              className="min-h-[44px] rounded-2xl bg-amber-500 px-6 py-2.5 text-base font-black text-slate-950 hover:bg-amber-400"
            >
              Rematch in Lobby
            </button>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[44px] rounded-2xl border border-slate-300 bg-white px-6 py-2.5 text-base font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            Leave Room
          </button>
        </div>
      </div>

      {/* Leaderboard & Net Worth Sparklines */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-extrabold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Net Worth</th>
                <th className="px-4 py-3">Rent Collected</th>
                <th className="px-4 py-3">Rent Paid</th>
                <th className="px-4 py-3">Properties</th>
                <th className="px-4 py-3">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedPlayers.map(({ player, netWorth }) => {
                const hist = player.stats.netWorthHistory;
                const maxVal = Math.max(1, ...hist);
                const points = hist
                  .map((v, i) => {
                    const x = hist.length <= 1 ? 40 : (i / (hist.length - 1)) * 80;
                    const y = 26 - (v / maxVal) * 22;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <tr key={player.id}>
                    <td className="flex items-center gap-2 px-4 py-3 font-bold">
                      <PlayerBadge name={player.name} color={player.color} size="xs" />
                      <span>{player.name}</span>
                      {player.bankrupt && (
                        <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700 dark:bg-rose-950 dark:text-rose-200">
                          Bankrupt
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-black">
                      {sym}
                      {netWorth}
                    </td>
                    <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400">
                      {sym}
                      {player.stats.rentCollected}
                    </td>
                    <td className="px-4 py-3 text-rose-600 dark:text-rose-400">
                      {sym}
                      {player.stats.rentPaid}
                    </td>
                    <td className="px-4 py-3">{player.stats.propertiesBought}</td>
                    <td className="px-4 py-3">
                      <svg width="84" height="28" aria-label={`${player.name} net worth trend`}>
                        <polyline
                          fill="none"
                          stroke={player.color}
                          strokeWidth="2.5"
                          points={points}
                        />
                      </svg>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
