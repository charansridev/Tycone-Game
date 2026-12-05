'use client';

import {
  deriveRentTable,
  type BoardTile,
  type GameAction,
  type GameState,
} from '@tycoon-yatra/shared';
import { PlayerBadge } from './PlayerBadge';

interface PropertyModalProps {
  tile: BoardTile | null;
  state: GameState;
  playerId: string;
  isSpectator: boolean;
  onAction: (action: GameAction) => void;
  onClose: () => void;
}

export function PropertyModal({
  tile,
  state,
  playerId,
  isSpectator,
  onAction,
  onClose,
}: PropertyModalProps) {
  if (!tile) return null;

  const sym = state.edition.currencySymbol;
  const prop = state.ownership[tile.index];
  const owner = prop ? state.players[prop.ownerId] : undefined;
  const group = tile.groupId ? state.edition.groups.find((g) => g.id === tile.groupId) : undefined;
  const isOwner = !isSpectator && prop !== undefined && prop.ownerId === playerId;
  const isMortgaged = prop !== undefined && prop.mortgaged;
  const rentTable =
    tile.type === 'city' ? (tile.rentTable ?? deriveRentTable(tile.price ?? 100)) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="property-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border-2 border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-4"
          style={{
            backgroundColor: group?.color ?? '#334155',
            color: '#ffffff',
          }}
        >
          <div className="flex items-center gap-2.5">
            <span className="text-2xl" aria-hidden="true">
              {group?.flag ?? tile.icon ?? '📍'}
            </span>
            <div>
              {group && (
                <p className="text-xs font-extrabold uppercase tracking-wider opacity-90">
                  {group.name}
                </p>
              )}
              <h2 id="property-modal-title" className="text-xl font-black">
                {tile.name}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close property details"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-black/20 font-bold text-white hover:bg-black/30"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 p-5 text-sm">
          {tile.price !== undefined && (
            <div className="flex items-center justify-between rounded-2xl bg-slate-100 px-4 py-2.5 dark:bg-slate-800">
              <span className="font-bold text-slate-600 dark:text-slate-300">List Price</span>
              <span className="text-lg font-black text-slate-900 dark:text-white">
                {sym}
                {tile.price}
              </span>
            </div>
          )}

          {owner ? (
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 px-4 py-2.5 dark:border-slate-700">
              <span className="font-bold text-slate-600 dark:text-slate-300">Owner</span>
              <span className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                <PlayerBadge name={owner.name} color={owner.color} size="xs" />
                <span>{owner.name}</span>
                {prop?.mortgaged && (
                  <span className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-700 dark:bg-rose-900/50 dark:text-rose-200">
                    Mortgaged
                  </span>
                )}
              </span>
            </div>
          ) : tile.price !== undefined ? (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-center text-xs font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              Unowned — Available to purchase!
            </p>
          ) : (
            <p className="text-slate-600 dark:text-slate-300">
              {tile.subtitle ?? `Special board space (${tile.type.replace(/_/g, ' ')})`}
              {tile.taxAmount !== undefined ? ` — Fee: ${sym}${tile.taxAmount}` : ''}
            </p>
          )}

          {rentTable && (
            <div className="space-y-1.5 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex justify-between">
                <span>Base Rent</span>
                <span className="font-bold">
                  {sym}
                  {rentTable[0]}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                <span>Full Country Set (x2)</span>
                <span className="font-bold">
                  {sym}
                  {rentTable[0] * 2}
                </span>
              </div>
              {[1, 2, 3, 4].map((h) => (
                <div key={h} className="flex justify-between">
                  <span>
                    {h} Homestay{h > 1 ? 's' : ''}
                  </span>
                  <span className="font-bold">
                    {sym}
                    {rentTable[h]}
                  </span>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-200 pt-1.5 font-black text-amber-700 dark:border-slate-700 dark:text-amber-300">
                <span>Grand Palace</span>
                <span>
                  {sym}
                  {rentTable[5]}
                </span>
              </div>
              {group && (
                <div className="flex justify-between pt-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Build Cost</span>
                  <span>
                    {sym}
                    {group.houseCost} each
                  </span>
                </div>
              )}
            </div>
          )}

          {tile.type === 'airport' && (
            <div className="space-y-1 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex justify-between">
                <span>1 Hub owned</span>
                <span className="font-bold">{sym}25</span>
              </div>
              <div className="flex justify-between">
                <span>2 Hubs owned</span>
                <span className="font-bold">{sym}50</span>
              </div>
              <div className="flex justify-between">
                <span>3 Hubs owned</span>
                <span className="font-bold">{sym}100</span>
              </div>
              <div className="flex justify-between">
                <span>4 Hubs owned</span>
                <span className="font-bold">{sym}200</span>
              </div>
            </div>
          )}

          {tile.type === 'utility' && (
            <div className="space-y-1 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex justify-between">
                <span>1 Utility owned</span>
                <span className="font-bold">4 × Dice Roll</span>
              </div>
              <div className="flex justify-between">
                <span>2 Utilities owned</span>
                <span className="font-bold">10 × Dice Roll</span>
              </div>
            </div>
          )}

          {tile.price !== undefined && (
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Mortgage Value: {sym}
                {Math.floor(tile.price * 0.5)}
              </span>
              <span>
                Unmortgage: {sym}
                {Math.floor(tile.price * 0.5) + Math.ceil(Math.floor(tile.price * 0.5) * 0.1)}
              </span>
            </div>
          )}

          {isOwner && (
            <div className="grid grid-cols-2 gap-2 pt-2">
              {tile.type === 'city' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onAction({ type: 'BUILD_BUILDING', playerId, tileIndex: tile.index });
                    }}
                    className="min-h-[44px] rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-white hover:bg-emerald-400"
                  >
                    + Build
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAction({ type: 'SELL_BUILDING', playerId, tileIndex: tile.index });
                    }}
                    className="min-h-[44px] rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-400"
                  >
                    - Sell Building
                  </button>
                </>
              )}
              {isMortgaged ? (
                <button
                  type="button"
                  onClick={() => {
                    onAction({ type: 'UNMORTGAGE_PROPERTY', playerId, tileIndex: tile.index });
                  }}
                  className="col-span-2 min-h-[44px] rounded-xl bg-indigo-600 px-3 py-2 text-xs font-black text-white hover:bg-indigo-500"
                >
                  Unmortgage
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onAction({ type: 'MORTGAGE_PROPERTY', playerId, tileIndex: tile.index });
                  }}
                  className="col-span-2 min-h-[44px] rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  Mortgage (+{sym}
                  {Math.floor((tile.price ?? 0) * 0.5)})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
