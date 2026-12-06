'use client';

import {
  START_LANDING_BONUS,
  TIMEOUT_FINE,
  getCurrentPlayerId,
  type BoardTile,
  type EmojiReaction,
  type GameAction,
  type GameState,
} from '@tycoon-yatra/shared';
import { useEffect, useRef, useState } from 'react';
import {
  BOARD_TRACK_TEMPLATE,
  getTileGridMeta,
  getTokenSlotOffsetPct,
  type BoardEdge,
} from '../lib/boardGeometry';
import { TOKEN_STEP_MS, TOKEN_TELEPORT_MS } from '../lib/motion';
import { AnimatedDice } from './AnimatedDice';
import { getInitials } from './PlayerBadge';

export interface FloatingDelta {
  id: string;
  playerId: string;
  amount: number;
}

export interface TokenMotionState {
  mode: 'idle' | 'step' | 'fly';
  seq: number;
}

export interface TileFlashState {
  color: string;
  seq: number;
}

interface GameBoardProps {
  state: GameState;
  playerId: string;
  isSpectator: boolean;
  boardTilt: boolean;
  darkMode: boolean;
  diceRolling: boolean;
  rollKey: number;
  displayedPositions: Record<string, number>;
  tokenMotions: Record<string, TokenMotionState>;
  tileFlashes: Record<number, TileFlashState>;
  latestToast: string | null;
  auctionDeadlineMs: number | null;
  turnDeadlineMs: number | null;
  floatingDeltas: FloatingDelta[];
  reactions: EmojiReaction[];
  onSelectTile: (tile: BoardTile) => void;
  onAction: (action: GameAction) => void;
}

function getCornerBadge(tile: BoardTile, sym: string, startSalary: number): string {
  switch (tile.type) {
    case 'start':
      return `+${sym}${startSalary}/+${START_LANDING_BONUS}`;
    case 'timeout':
      return 'Visiting';
    case 'holiday':
      return 'Free Stop';
    case 'go_to_timeout':
      return 'Direct';
    default:
      return '';
  }
}

function getTileSurfaceClass(tile: BoardTile, isActivePlayerTile: boolean): string {
  if (isActivePlayerTile) {
    return 'bg-amber-50/95 dark:bg-slate-800';
  }
  switch (tile.type) {
    case 'start':
      return 'bg-gradient-to-br from-emerald-50 to-amber-50 dark:from-emerald-950/80 dark:to-slate-900';
    case 'timeout':
      return 'bg-gradient-to-br from-slate-100 to-amber-50/70 dark:from-slate-800/90 dark:to-slate-900';
    case 'holiday':
      return 'bg-gradient-to-br from-sky-50 to-emerald-50 dark:from-sky-950/70 dark:to-slate-900';
    case 'go_to_timeout':
      return 'bg-gradient-to-br from-rose-50 to-amber-50 dark:from-rose-950/70 dark:to-slate-900';
    case 'airport':
      return 'bg-sky-50/90 dark:bg-sky-950/45';
    case 'utility':
      return 'bg-violet-50/85 dark:bg-violet-950/40';
    case 'tax':
      return 'bg-rose-50/85 dark:bg-rose-950/40';
    case 'surprise':
      return 'bg-amber-50/90 dark:bg-amber-950/40';
    case 'lucky_bag':
      return 'bg-teal-50/85 dark:bg-teal-950/40';
    default:
      return 'bg-white/95 dark:bg-slate-900/95';
  }
}

function getCityFlexDirection(edge: BoardEdge): string {
  switch (edge) {
    case 'top':
      return 'flex-col-reverse';
    case 'left':
      return 'flex-row-reverse';
    case 'right':
      return 'flex-row';
    default:
      return 'flex-col';
  }
}

function getBandClasses(edge: BoardEdge): string {
  if (edge === 'left' || edge === 'right') {
    const cornerRadius = edge === 'left' ? 'rounded-r-[5px]' : 'rounded-l-[5px]';
    return `h-full w-[24%] shrink-0 flex-col justify-between py-0.5 px-[1px] ${cornerRadius}`;
  }
  const cornerRadius = edge === 'top' ? 'rounded-b-[5px]' : 'rounded-t-[5px]';
  return `w-full h-[24%] shrink-0 flex-row justify-between px-1 py-[1px] ${cornerRadius}`;
}

export function GameBoard({
  state,
  playerId,
  isSpectator,
  boardTilt,
  darkMode,
  diceRolling,
  rollKey,
  displayedPositions,
  tokenMotions,
  tileFlashes,
  latestToast,
  auctionDeadlineMs,
  turnDeadlineMs,
  floatingDeltas,
  reactions,
  onSelectTile,
  onAction,
}: GameBoardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customBid, setCustomBid] = useState('');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [gridSize, setGridSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setGridSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!auctionDeadlineMs && !turnDeadlineMs) return;
    const iv = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => {
      clearInterval(iv);
    };
  }, [auctionDeadlineMs, turnDeadlineMs]);

  const sym = state.edition.currencySymbol;
  const currentId = getCurrentPlayerId(state);
  const currentPlayer = state.players[currentId];
  const me = state.players[playerId];
  const isMyTurn = !isSpectator && currentId === playerId && !me?.bankrupt;
  const activeTileIndex = currentPlayer
    ? (displayedPositions[currentPlayer.id] ?? currentPlayer.position)
    : -1;

  const groupMap = new Map(state.edition.groups.map((g) => [g.id, g]));
  const activePlayers = Object.values(state.players).filter((p) => !p.bankrupt);

  // Group active players by their currently displayed tile so co-located pins fan cleanly
  const tileGroups = new Map<number, typeof activePlayers>();
  for (const tp of activePlayers) {
    const tileIdx = displayedPositions[tp.id] ?? tp.position;
    const bucket = tileGroups.get(tileIdx);
    if (bucket) {
      bucket.push(tp);
    } else {
      tileGroups.set(tileIdx, [tp]);
    }
  }

  const auctionSecLeft = auctionDeadlineMs
    ? Math.max(0, Math.ceil((auctionDeadlineMs - nowMs) / 1000))
    : null;
  const turnSecLeft = turnDeadlineMs
    ? Math.max(0, Math.ceil((turnDeadlineMs - nowMs) / 1000))
    : null;

  const pendingBuyTile =
    state.pendingBuyTileIndex !== null ? state.edition.tiles[state.pendingBuyTileIndex] : undefined;

  const auction = state.activeAuction;
  const auctionTile = auction ? state.edition.tiles[auction.tileIndex] : undefined;
  const minAuctionBid = auction
    ? auction.highestBidderId === null
      ? 1
      : auction.currentBid + 1
    : 1;
  const canIBid =
    !isSpectator &&
    auction !== null &&
    auction.eligiblePlayerIds.includes(playerId) &&
    !auction.passedPlayerIds.includes(playerId) &&
    auction.highestBidderId !== playerId;

  const isMyDebt =
    !isSpectator &&
    state.phase === 'AWAIT_DEBT_RESOLUTION' &&
    state.pendingDebt?.debtorId === playerId;

  return (
    <div className="mx-auto w-full max-w-[760px]" style={{ containerType: 'inline-size' }}>
      <div
        className={`board-frame rounded-[28px] p-2 transition-transform duration-300 sm:p-2.5 ${
          boardTilt ? 'board-tilt' : ''
        }`}
      >
        <div
          ref={gridRef}
          className="relative grid aspect-square w-full gap-[2px] rounded-2xl p-0.5"
          style={{
            gridTemplateColumns: BOARD_TRACK_TEMPLATE,
            gridTemplateRows: BOARD_TRACK_TEMPLATE,
            backgroundColor: darkMode ? '#0b1220' : state.edition.theme.boardBg,
          }}
        >
          {state.edition.tiles.map((tile) => {
            const meta = getTileGridMeta(tile.index);
            const group = tile.groupId ? groupMap.get(tile.groupId) : undefined;
            const prop = state.ownership[tile.index];
            const owner = prop ? state.players[prop.ownerId] : undefined;
            const flash = tileFlashes[tile.index];
            const isActivePlayerTile = tile.index === activeTileIndex;
            const spotlightColor = currentPlayer?.color ?? '#f59e0b';
            const isCorner = meta.edge === 'corner';
            const isVerticalBand = meta.edge === 'left' || meta.edge === 'right';

            const tileShadow = owner ? `inset 0 0 0 2px ${owner.color}` : undefined;

            return (
              <button
                key={tile.index}
                type="button"
                onClick={() => {
                  onSelectTile(tile);
                }}
                aria-label={`${tile.name}${tile.price ? `, price ${sym}${tile.price}` : ''}${owner ? `, owned by ${owner.name}` : ''}`}
                style={{
                  gridRow: meta.row,
                  gridColumn: meta.col,
                  boxShadow: tileShadow,
                }}
                className={`tile-surface group relative flex cursor-pointer overflow-hidden rounded-[7px] border border-slate-300/80 text-left transition-transform duration-150 hover:z-20 hover:scale-[1.04] focus:z-20 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-slate-700/80 ${
                  isCorner ? 'flex-col items-center justify-between p-1 text-center' : ''
                } ${!isCorner && group ? `${getCityFlexDirection(meta.edge)} justify-between` : ''} ${
                  !isCorner && !group
                    ? 'flex-col items-center justify-between p-0.5 text-center'
                    : ''
                } ${getTileSurfaceClass(tile, isActivePlayerTile)} ${
                  isActivePlayerTile ? 'z-10' : ''
                } ${prop?.mortgaged ? 'mortgage-stripes opacity-85' : ''}`}
              >
                {/* Breadcrumb trail flash on hop arrival */}
                {flash && (
                  <span
                    key={flash.seq}
                    className="animate-tile-flash pointer-events-none absolute inset-0 rounded-[6px]"
                    style={{ backgroundColor: flash.color }}
                    aria-hidden="true"
                  />
                )}

                {/* Calm breathing spotlight on current turn tile */}
                {isActivePlayerTile && (
                  <span
                    className="animate-ring-breathe pointer-events-none absolute inset-0 z-10 rounded-[7px]"
                    style={{
                      boxShadow: `0 0 0 2.5px ${spotlightColor}, 0 0 14px ${spotlightColor}aa`,
                    }}
                    aria-hidden="true"
                  />
                )}

                {isCorner ? (
                  <>
                    <span className="corner-label line-clamp-1 font-black tracking-tight text-slate-900 dark:text-slate-100">
                      {tile.name}
                    </span>
                    <span className="corner-icon" aria-hidden="true">
                      {tile.icon ?? '📍'}
                    </span>
                    <span className="tile-price rounded-full bg-white/80 px-1.5 py-0.5 font-extrabold text-slate-700 dark:bg-slate-800/90 dark:text-slate-200">
                      {getCornerBadge(tile, sym, state.settings.startSalary)}
                    </span>
                  </>
                ) : (
                  <>
                    {/* Inward-facing country color band for cities */}
                    {group && (
                      <div
                        className={`flex items-center overflow-hidden font-black text-white ${getBandClasses(meta.edge)}`}
                        style={{ backgroundColor: group.color }}
                      >
                        <span className="band-flag leading-none" aria-hidden="true">
                          {group.flag}
                        </span>
                        {prop && (prop.hasPalace || prop.houses > 0) && (
                          <div
                            className={`flex items-center gap-[2px] ${
                              isVerticalBand ? 'flex-col' : 'flex-row'
                            }`}
                            aria-hidden="true"
                          >
                            {prop.hasPalace ? (
                              <span className="building-palace" />
                            ) : (
                              Array.from({ length: prop.houses }).map((_, idx) => (
                                <span key={idx} className="building-house" />
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Main tile face: icon + name + price/tax */}
                    <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-between px-0.5 py-0.5 text-center">
                      <span className="tile-icon" aria-hidden="true">
                        {tile.icon ?? '📍'}
                      </span>
                      <span className="tile-name line-clamp-2 w-full break-words font-extrabold text-slate-900 dark:text-slate-100">
                        {tile.name}
                      </span>
                      <div className="tile-price flex items-center justify-center gap-0.5 font-bold text-slate-700 dark:text-slate-200">
                        {owner && (
                          <span
                            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full ring-1 ring-white dark:ring-slate-900"
                            style={{ backgroundColor: owner.color }}
                            aria-hidden="true"
                          />
                        )}
                        {tile.price !== undefined && (
                          <span>
                            {sym}
                            {tile.price}
                          </span>
                        )}
                        {tile.taxAmount !== undefined && (
                          <span className="text-rose-600 dark:text-rose-400">
                            -{sym}
                            {tile.taxAmount}
                          </span>
                        )}
                        {prop?.mortgaged && (
                          <span className="rounded bg-slate-700 px-1 text-[0.7em] font-black text-white">
                            M
                          </span>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </button>
            );
          })}

          {/* Elevated Center Tabletop Felt Hub */}
          <div
            style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
            className={`relative flex flex-col items-center justify-between overflow-y-auto rounded-2xl border p-3 text-center sm:p-6 ${
              darkMode ? 'felt-dark border-emerald-800/40' : 'felt-light border-amber-300/70'
            }`}
          >
            {/* Subtle compass-rose tabletop watermark */}
            <svg
              aria-hidden="true"
              viewBox="0 0 120 120"
              className="pointer-events-none absolute top-1/2 left-1/2 h-48 w-48 -translate-x-1/2 -translate-y-1/2 text-amber-800 opacity-[0.06] dark:text-emerald-300 dark:opacity-[0.08] sm:h-64 sm:w-64"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
            >
              <circle cx="60" cy="60" r="46" strokeDasharray="3 4" />
              <circle cx="60" cy="60" r="30" />
              <path d="M60 6 L66 54 L114 60 L66 66 L60 114 L54 66 L6 60 L54 54 Z" />
            </svg>

            {/* Zone 1: Edition, Round & Active Turn */}
            <div className="relative z-10 w-full space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-slate-600 dark:text-emerald-200/80">
                <span>
                  {state.edition.name} · Round {state.roundNumber}
                </span>
                <div className="flex items-center gap-1.5">
                  {state.settings.vacationCash && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900 dark:bg-emerald-900/70 dark:text-emerald-200">
                      Pot: {sym}
                      {state.bank.holidayPot}
                    </span>
                  )}
                  {turnSecLeft !== null && (
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200">
                      {turnSecLeft}s
                    </span>
                  )}
                </div>
              </div>

              {currentPlayer && (
                <div
                  className="mx-auto inline-flex items-center gap-2 rounded-full border-2 bg-white/95 px-3.5 py-1 text-xs font-extrabold text-slate-900 shadow-sm dark:bg-slate-900/90 dark:text-white sm:text-sm"
                  style={{ borderColor: currentPlayer.color }}
                >
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-black text-white"
                    style={{ backgroundColor: currentPlayer.color }}
                    aria-hidden="true"
                  >
                    {getInitials(currentPlayer.name)}
                  </span>
                  <span>
                    {currentPlayer.id === playerId ? 'Your Turn' : `${currentPlayer.name}’s Turn`}
                  </span>
                  {currentPlayer.inTimeout && (
                    <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                      Time-Out
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Zone 2: Animated Dice + Concise Toast */}
            <div className="relative z-10 my-2 flex flex-col items-center gap-3">
              <AnimatedDice
                lastDice={state.lastDice}
                rolling={diceRolling}
                rollKey={rollKey}
                canRollClick={isMyTurn && state.phase === 'AWAIT_ROLL'}
                onRollClick={() => {
                  onAction({ type: 'ROLL_DICE', playerId });
                }}
              />

              {latestToast && (
                <p
                  role="status"
                  aria-live="polite"
                  className="max-w-xs rounded-2xl border border-amber-300/80 bg-white/90 px-3.5 py-2 text-xs font-bold text-slate-800 shadow-sm dark:border-emerald-700/50 dark:bg-slate-900/85 dark:text-slate-100"
                >
                  {latestToast}
                </p>
              )}
            </div>

            {/* Zone 3: Single Clear Action Area */}
            <div className="relative z-10 w-full max-w-sm space-y-2">
              {state.phase === 'AWAIT_BUY_DECISION' && pendingBuyTile && (
                <div className="space-y-2 rounded-2xl border-2 border-emerald-500 bg-white/95 p-3.5 shadow-lg dark:bg-slate-900">
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white sm:text-base">
                    {pendingBuyTile.name} — {sym}
                    {pendingBuyTile.price}
                  </p>
                  {isMyTurn ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={(me?.cash ?? 0) < (pendingBuyTile.price ?? 0)}
                        onClick={() => {
                          onAction({ type: 'BUY_PROPERTY', playerId });
                        }}
                        className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white shadow hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                      >
                        Buy ({sym}
                        {pendingBuyTile.price})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAction({ type: 'DECLINE_PROPERTY', playerId });
                        }}
                        className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 shadow hover:bg-amber-400 sm:text-sm"
                      >
                        {state.settings.auctionUnbought ? 'Auction' : 'Pass'}
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Waiting for {currentPlayer?.name}...
                    </p>
                  )}
                </div>
              )}

              {state.phase === 'AUCTION' && auction && auctionTile && (
                <div className="space-y-2 rounded-2xl border-2 border-indigo-400 bg-white/95 p-3.5 shadow-lg dark:border-indigo-500 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span>Auction: {auctionTile.name}</span>
                    {auctionSecLeft !== null && (
                      <span className="rounded-full bg-rose-500 px-2.5 py-0.5 text-white">
                        {auctionSecLeft}s
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {auction.highestBidderId
                      ? `Top Bid: ${sym}${auction.currentBid} (${state.players[auction.highestBidderId]?.name ?? ''})`
                      : `Opening at ${sym}1 (List ${sym}${auctionTile.price ?? 0})`}
                  </p>

                  {canIBid && (
                    <div className="space-y-1.5">
                      <div className="flex gap-1.5">
                        {[0, 10, 50].map((inc) => {
                          const bidVal = minAuctionBid + inc;
                          return (
                            <button
                              key={inc}
                              type="button"
                              disabled={(me?.cash ?? 0) < bidVal}
                              onClick={() => {
                                onAction({ type: 'PLACE_BID', playerId, amount: bidVal });
                              }}
                              className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-indigo-600 px-2 py-1 text-xs font-black text-white hover:bg-indigo-500 disabled:opacity-40"
                            >
                              {sym}
                              {bidVal}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            onAction({ type: 'PASS_AUCTION', playerId });
                          }}
                          className="min-h-[44px] cursor-pointer rounded-xl bg-slate-200 px-3 py-1 text-xs font-bold text-slate-900 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100"
                        >
                          Pass
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={minAuctionBid}
                          max={me?.cash ?? 0}
                          placeholder={`Custom >= ${minAuctionBid}`}
                          value={customBid}
                          onChange={(e) => {
                            setCustomBid(e.target.value);
                          }}
                          className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const amt = Number(customBid);
                            if (amt >= minAuctionBid) {
                              onAction({ type: 'PLACE_BID', playerId, amount: amt });
                              setCustomBid('');
                            }
                          }}
                          className="min-h-[44px] cursor-pointer rounded-xl bg-amber-500 px-3 text-xs font-black text-slate-950 hover:bg-amber-400"
                        >
                          Bid
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {state.phase === 'AWAIT_DEBT_RESOLUTION' && state.pendingDebt && (
                <div className="space-y-2 rounded-2xl border-2 border-rose-500 bg-rose-50 p-3 text-xs font-bold text-rose-900 dark:bg-rose-950/80 dark:text-rose-100">
                  <p>
                    {state.players[state.pendingDebt.debtorId]?.name} owes {sym}
                    {state.pendingDebt.amount} ({state.pendingDebt.reason})
                  </p>
                  {isMyDebt && (
                    <div className="flex flex-col gap-1.5">
                      <p className="text-[11px] font-semibold">
                        Mortgage properties or sell buildings to raise cash, or declare bankruptcy.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onAction({ type: 'DECLARE_BANKRUPTCY', playerId });
                        }}
                        className="min-h-[44px] cursor-pointer rounded-xl bg-rose-600 px-3 py-2 font-black text-white hover:bg-rose-500"
                      >
                        Declare Bankruptcy
                      </button>
                    </div>
                  )}
                </div>
              )}

              {isMyTurn && state.phase === 'AWAIT_ROLL' && (
                <div className="space-y-2">
                  {me?.inTimeout ? (
                    <div className="space-y-2 rounded-2xl border-2 border-amber-400 bg-amber-50/95 p-3 shadow-md dark:border-amber-500/70 dark:bg-slate-900/95">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-amber-900 dark:text-amber-300">
                        In Time-Out · Attempt {me.timeoutAttempts + 1} of 3
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onAction({ type: 'ROLL_DICE', playerId });
                        }}
                        className="min-h-[48px] w-full cursor-pointer rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-black text-slate-950 shadow transition hover:bg-amber-400 active:scale-[0.98] sm:text-base"
                      >
                        Roll for Doubles
                      </button>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={me.cash < TIMEOUT_FINE}
                          onClick={() => {
                            onAction({ type: 'PAY_TIMEOUT_FINE', playerId });
                          }}
                          className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white shadow hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Pay {sym}
                          {TIMEOUT_FINE} &amp; Exit Time-Out
                        </button>
                        {me.getOutCards > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              onAction({ type: 'USE_TIMEOUT_CARD', playerId });
                            }}
                            className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
                          >
                            Use Free Pass ({me.getOutCards})
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onAction({ type: 'ROLL_DICE', playerId });
                      }}
                      className="min-h-[48px] w-full cursor-pointer rounded-2xl bg-amber-500 px-5 py-3 text-base font-black text-slate-950 shadow-lg transition hover:bg-amber-400 active:scale-[0.98]"
                    >
                      Roll Dice
                    </button>
                  )}
                </div>
              )}

              {isMyTurn && state.phase === 'AWAIT_END_TURN' && (
                <div className="space-y-2">
                  {me?.inTimeout && (
                    <div className="flex flex-wrap gap-2 rounded-2xl border border-amber-400 bg-amber-50/95 p-2.5 dark:border-amber-500/70 dark:bg-slate-900/95">
                      <button
                        type="button"
                        disabled={me.cash < TIMEOUT_FINE}
                        onClick={() => {
                          onAction({ type: 'PAY_TIMEOUT_FINE', playerId });
                        }}
                        className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 shadow hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Pay {sym}
                        {TIMEOUT_FINE} &amp; Exit Time-Out
                      </button>
                      {me.getOutCards > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onAction({ type: 'USE_TIMEOUT_CARD', playerId });
                          }}
                          className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
                        >
                          Use Free Pass ({me.getOutCards})
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onAction({ type: 'END_TURN', playerId });
                    }}
                    className="min-h-[48px] w-full cursor-pointer rounded-2xl bg-emerald-600 px-5 py-3 text-base font-black text-white shadow-lg transition hover:bg-emerald-500 active:scale-[0.98]"
                  >
                    End Turn
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* GPU-composited 60fps Token Glide Overlay Layer */}
          <div className="pointer-events-none absolute inset-0 z-30">
            {activePlayers.map((tp) => {
              const tileIdx = displayedPositions[tp.id] ?? tp.position;
              const bucket = tileGroups.get(tileIdx) ?? [tp];
              const slotIndex = Math.max(0, bucket.indexOf(tp));
              const meta = getTileGridMeta(tileIdx);
              const slot = getTokenSlotOffsetPct(slotIndex, bucket.length, meta.edge);
              const xPct = meta.xPct + slot.dxPct;
              const yPct = meta.yPct + slot.dyPct;

              const isTurnToken = tp.id === currentId;
              const motion = tokenMotions[tp.id];
              const mode = motion?.mode ?? 'idle';
              const transitionDurationMs =
                mode === 'fly' ? TOKEN_TELEPORT_MS : mode === 'step' ? TOKEN_STEP_MS : 260;
              const transitionTiming =
                mode === 'fly'
                  ? 'cubic-bezier(0.65, 0, 0.35, 1)'
                  : mode === 'step'
                    ? 'cubic-bezier(0.33, 0, 0.25, 1)'
                    : 'ease-out';

              const reaction = reactions.find((r) => r.playerId === tp.id);
              const delta = floatingDeltas.find((d) => d.playerId === tp.id);

              const positionStyle =
                gridSize.width > 0 && gridSize.height > 0
                  ? {
                      transform: `translate3d(${(xPct / 100) * gridSize.width}px, ${(yPct / 100) * gridSize.height}px, 0) translate(-50%, -50%)`,
                    }
                  : {
                      left: `${xPct}%`,
                      top: `${yPct}%`,
                      transform: 'translate(-50%, -50%)',
                    };

              const bounceClass =
                mode === 'step' ? 'animate-token-step' : mode === 'fly' ? 'animate-token-fly' : '';

              return (
                <div
                  key={tp.id}
                  className="token-glide absolute top-0 left-0"
                  style={{
                    ...positionStyle,
                    transition: `transform ${transitionDurationMs}ms ${transitionTiming}`,
                    zIndex: isTurnToken ? 40 : 30 + slotIndex,
                  }}
                >
                  <div
                    key={motion?.seq ?? 0}
                    className={`relative flex flex-col items-center ${bounceClass}`}
                  >
                    {isTurnToken && (
                      <span
                        className="animate-token-halo token-pin absolute top-0 left-1/2 -translate-x-1/2 rounded-full"
                        style={{ backgroundColor: tp.color }}
                        aria-hidden="true"
                      />
                    )}

                    <span
                      className="token-pin relative flex items-center justify-center rounded-full border-2 border-white font-black text-white shadow-lg dark:border-slate-950"
                      style={{
                        backgroundColor: tp.color,
                        backgroundImage:
                          'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.42), transparent 58%)',
                        boxShadow: `0 0 0 2px ${tp.color}, 0 6px 14px rgba(15,23,42,0.45)`,
                      }}
                      title={tp.name}
                    >
                      {getInitials(tp.name)}
                    </span>

                    {isTurnToken && (
                      <span
                        className="token-tag mt-0.5 max-w-[74px] truncate rounded-full px-1.5 py-[1px] font-black text-white shadow-sm"
                        style={{ backgroundColor: tp.color }}
                      >
                        {tp.name}
                      </span>
                    )}

                    {reaction && (
                      <span className="animate-float-up absolute -top-7 left-1/2 -translate-x-1/2 rounded-full bg-white px-1.5 py-0.5 text-sm shadow-md dark:bg-slate-800">
                        {reaction.emoji}
                      </span>
                    )}

                    {delta && (
                      <span
                        className={`animate-float-up absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-black shadow-md ${
                          delta.amount >= 0 ? 'bg-emerald-500 text-white' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {delta.amount >= 0
                          ? `+${sym}${delta.amount}`
                          : `-${sym}${Math.abs(delta.amount)}`}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
