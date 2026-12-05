'use client';

import {
  TIMEOUT_FINE,
  getCurrentPlayerId,
  type BoardTile,
  type EmojiReaction,
  type GameAction,
  type GameState,
} from '@tycoon-yatra/shared';
import { useEffect, useState } from 'react';
import { AnimatedDice } from './AnimatedDice';
import { getInitials } from './PlayerBadge';

export interface FloatingDelta {
  id: string;
  playerId: string;
  amount: number;
}

interface GameBoardProps {
  state: GameState;
  playerId: string;
  isSpectator: boolean;
  boardTilt: boolean;
  darkMode: boolean;
  diceRolling: boolean;
  displayedPositions: Record<string, number>;
  latestToast: string | null;
  auctionDeadlineMs: number | null;
  turnDeadlineMs: number | null;
  floatingDeltas: FloatingDelta[];
  reactions: EmojiReaction[];
  onSelectTile: (tile: BoardTile) => void;
  onAction: (action: GameAction) => void;
}

function getTileGridPosition(index: number): { row: number; col: number } {
  if (index === 0) return { row: 11, col: 11 };
  if (index >= 1 && index <= 9) return { row: 11, col: 11 - index };
  if (index === 10) return { row: 11, col: 1 };
  if (index >= 11 && index <= 19) return { row: 11 - (index - 10), col: 1 };
  if (index === 20) return { row: 1, col: 1 };
  if (index >= 21 && index <= 29) return { row: 1, col: 1 + (index - 20) };
  if (index === 30) return { row: 1, col: 11 };
  return { row: 1 + (index - 30), col: 11 };
}

export function GameBoard({
  state,
  playerId,
  isSpectator,
  boardTilt,
  darkMode,
  diceRolling,
  displayedPositions,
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
    <div className="mx-auto w-full max-w-[740px]">
      <div
        className={`grid aspect-square w-full grid-cols-11 grid-rows-11 gap-0.5 rounded-3xl border-4 border-amber-300/90 p-1.5 shadow-2xl transition-transform duration-300 dark:border-emerald-900/70 ${
          boardTilt ? 'board-tilt' : ''
        }`}
        style={{ backgroundColor: darkMode ? '#0f172a' : state.edition.theme.boardBg }}
      >
        {state.edition.tiles.map((tile) => {
          const { row, col } = getTileGridPosition(tile.index);
          const group = tile.groupId ? groupMap.get(tile.groupId) : undefined;
          const prop = state.ownership[tile.index];
          const owner = prop ? state.players[prop.ownerId] : undefined;
          const tokensHere = activePlayers.filter(
            (p) => (displayedPositions[p.id] ?? p.position) === tile.index,
          );
          const isActivePlayerTile = tile.index === activeTileIndex;
          const isBottom = row === 11;
          const isTop = row === 1;
          const isLeft = col === 1 && row > 1 && row < 11;

          const tileShadow = isActivePlayerTile
            ? `0 0 0 3px ${currentPlayer?.color ?? '#f59e0b'}, 0 0 18px ${currentPlayer?.color ?? '#f59e0b'}88`
            : owner
              ? `inset 0 0 0 2px ${owner.color}`
              : undefined;

          return (
            <button
              key={tile.index}
              type="button"
              onClick={() => {
                onSelectTile(tile);
              }}
              aria-label={`${tile.name}${tile.price ? `, price ${sym}${tile.price}` : ''}${owner ? `, owned by ${owner.name}` : ''}`}
              style={{
                gridRow: row,
                gridColumn: col,
                boxShadow: tileShadow,
              }}
              className={`group relative flex cursor-pointer flex-col justify-between overflow-visible rounded-lg border border-slate-300/80 bg-white/95 p-0.5 text-left transition hover:z-20 hover:scale-[1.05] focus:z-20 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-slate-700/90 dark:bg-slate-900/95 ${
                isActivePlayerTile ? 'z-20 bg-amber-50 dark:bg-slate-800' : ''
              } ${prop?.mortgaged ? 'mortgage-stripes opacity-80' : ''}`}
            >
              {/* Color Banner */}
              {group && (
                <div
                  className={`flex items-center justify-between overflow-hidden rounded-t-[5px] px-1 text-[7px] font-black text-white sm:text-[9px] ${
                    isLeft || (!isBottom && !isTop) ? 'h-2.5 sm:h-3' : 'h-3 sm:h-4'
                  }`}
                  style={{ backgroundColor: group.color }}
                >
                  <span aria-hidden="true">{group.flag}</span>
                  {prop && (prop.hasPalace || prop.houses > 0) && (
                    <span className="truncate">
                      {prop.hasPalace ? '🏰' : '🏠'.repeat(prop.houses)}
                    </span>
                  )}
                </div>
              )}

              {/* Tile Icon & Name */}
              <div className="flex flex-1 flex-col items-center justify-center px-0.5 text-center leading-tight">
                <span className="text-xs sm:text-sm" aria-hidden="true">
                  {tile.icon ?? '📍'}
                </span>
                <span className="line-clamp-2 text-[7px] font-extrabold text-slate-900 dark:text-slate-100 sm:text-[9px]">
                  {tile.name}
                </span>
              </div>

              {/* Price / Tax / Owner pip */}
              <div className="flex items-center justify-center gap-0.5 pb-0.5 text-[7px] font-bold text-slate-600 dark:text-slate-300 sm:text-[9px]">
                {owner && (
                  <span
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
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
              </div>

              {/* High-Visibility Player Pointers */}
              {tokensHere.length > 0 && (
                <div className="pointer-events-none absolute -top-1.5 inset-x-0 z-30 flex flex-wrap items-center justify-center gap-0.5">
                  {tokensHere.map((tp) => {
                    const isTurnToken = tp.id === currentId;
                    const reaction = reactions.find((r) => r.playerId === tp.id);
                    const delta = floatingDeltas.find((d) => d.playerId === tp.id);
                    return (
                      <div key={tp.id} className="relative">
                        {isTurnToken && (
                          <span
                            className="absolute -inset-1 animate-ping rounded-full opacity-55"
                            style={{ backgroundColor: tp.color }}
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className="animate-token-hop relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-[10px] font-black text-white shadow-lg dark:border-slate-950 sm:h-7 sm:w-7 sm:text-xs"
                          style={{
                            backgroundColor: tp.color,
                            boxShadow: `0 0 0 2px ${tp.color}, 0 4px 12px ${tp.color}cc`,
                          }}
                          title={tp.name}
                        >
                          {getInitials(tp.name)}
                        </span>
                        {reaction && (
                          <span className="animate-float-up absolute -top-6 left-0 rounded-full bg-white px-1.5 py-0.5 text-sm shadow-md dark:bg-slate-800">
                            {reaction.emoji}
                          </span>
                        )}
                        {delta && (
                          <span
                            className={`animate-float-up absolute -top-6 -left-3 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-black shadow-md ${
                              delta.amount >= 0
                                ? 'bg-emerald-500 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {delta.amount >= 0
                              ? `+${sym}${delta.amount}`
                              : `-${sym}${Math.abs(delta.amount)}`}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </button>
          );
        })}

        {/* Center Tabletop Felt Hub */}
        <div
          style={{ gridRow: '2 / 11', gridColumn: '2 / 11' }}
          className={`relative flex flex-col items-center justify-between overflow-y-auto rounded-2xl border p-3 text-center shadow-inner sm:p-6 ${
            darkMode ? 'felt-dark border-emerald-800/40' : 'felt-light border-amber-300/70'
          }`}
        >
          {/* Zone 1: Edition, Round & Active Turn */}
          <div className="w-full space-y-2">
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
          <div className="my-2 flex flex-col items-center gap-3">
            <AnimatedDice
              lastDice={state.lastDice}
              rolling={diceRolling}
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
          <div className="w-full max-w-sm space-y-2">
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
                <button
                  type="button"
                  onClick={() => {
                    onAction({ type: 'ROLL_DICE', playerId });
                  }}
                  className="min-h-[48px] w-full cursor-pointer rounded-2xl bg-amber-500 px-5 py-3 text-base font-black text-slate-950 shadow-lg transition hover:bg-amber-400 active:scale-[0.98]"
                >
                  {me?.inTimeout ? 'Roll for Doubles' : 'Roll Dice'}
                </button>
                {me?.inTimeout && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={me.cash < TIMEOUT_FINE}
                      onClick={() => {
                        onAction({ type: 'PAY_TIMEOUT_FINE', playerId });
                      }}
                      className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-40"
                    >
                      Pay {sym}
                      {TIMEOUT_FINE} Fine
                    </button>
                    {me.getOutCards > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onAction({ type: 'USE_TIMEOUT_CARD', playerId });
                        }}
                        className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                      >
                        Use Free Pass ({me.getOutCards})
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {isMyTurn && state.phase === 'AWAIT_END_TURN' && (
              <button
                type="button"
                onClick={() => {
                  onAction({ type: 'END_TURN', playerId });
                }}
                className="min-h-[48px] w-full cursor-pointer rounded-2xl bg-emerald-600 px-5 py-3 text-base font-black text-white shadow-lg transition hover:bg-emerald-500 active:scale-[0.98]"
              >
                End Turn
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
