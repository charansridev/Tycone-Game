'use client';

import {
  TIMEOUT_FINE,
  getCurrentPlayerId,
  type BoardTile,
  type ChatMessage,
  type EmojiReaction,
  type GameAction,
  type GameEvent,
  type GameState,
  type RoomPublicState,
} from '@tycoon-yatra/shared';
import { useState, type SyntheticEvent } from 'react';
import {
  GameBoard,
  type FloatingDelta,
  type TileFlashState,
  type TokenMotionState,
} from './GameBoard';
import {
  BriefcaseIcon,
  ChatIcon,
  CubeIcon,
  ListIcon,
  LogOutIcon,
  MoonIcon,
  SunIcon,
  SwapIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './Icons';
import { PlayerBadge } from './PlayerBadge';
import { PropertyModal } from './PropertyModal';
import { TradeModal } from './TradeModal';

interface GameRoomViewProps {
  room: RoomPublicState;
  state: GameState;
  playerId: string;
  isSpectator: boolean;
  eventsLog: Array<{ id: string; text: string }>;
  latestToast: string | null;
  diceRolling: boolean;
  rollKey: number;
  displayedPositions: Record<string, number>;
  tokenMotions: Record<string, TokenMotionState>;
  tileFlashes: Record<number, TileFlashState>;
  floatingDeltas: FloatingDelta[];
  reactions: EmojiReaction[];
  boardTilt: boolean;
  soundEnabled: boolean;
  darkMode: boolean;
  onToggleBoardTilt: () => void;
  onToggleSound: () => void;
  onToggleDarkMode: () => void;
  onAction: (action: GameAction) => void;
  onSendChat: (text: string) => void;
  onSendReaction: (emoji: string) => void;
  onLeave: () => void;
}

const QUICK_REACTIONS = ['👏', '😂', '😮', '🔥', '💸', '🙏'];

export function formatGameEvent(ev: GameEvent, state: GameState): string | null {
  const sym = state.edition.currencySymbol;
  const pName = (id: string) => state.players[id]?.name ?? 'Traveler';
  const tName = (idx: number) => state.edition.tiles[idx]?.name ?? `Tile ${idx}`;

  switch (ev.type) {
    case 'GAME_STARTED':
      return 'Match started! Bon voyage!';
    case 'TURN_STARTED':
      return `${pName(ev.playerId)}’s turn (Round ${ev.roundNumber}).`;
    case 'DICE_ROLLED':
      return `${pName(ev.playerId)} rolled ${ev.dice[0]} + ${ev.dice[1]}${ev.isDoubles ? ' (DOUBLES!)' : ''}.`;
    case 'PASSED_START':
      return `${pName(ev.playerId)} collected ${sym}${ev.amount} Start bonus.`;
    case 'LANDED_ON_START':
      return `${pName(ev.playerId)} landed on Start for an extra ${sym}${ev.amount} bonus!`;
    case 'PROPERTY_BOUGHT':
      return `${pName(ev.playerId)} bought ${tName(ev.tileIndex)} for ${sym}${ev.price}.`;
    case 'PROPERTY_DECLINED':
      return `${pName(ev.playerId)} passed on ${tName(ev.tileIndex)}.`;
    case 'RENT_PAID':
      return `${pName(ev.fromPlayerId)} paid ${sym}${ev.amount} rent to ${pName(ev.toPlayerId)} at ${tName(ev.tileIndex)}.`;
    case 'TAX_PAID':
      return `${pName(ev.playerId)} paid ${sym}${ev.amount} at ${tName(ev.tileIndex)}.`;
    case 'HOLIDAY_POT_COLLECTED':
      return `${pName(ev.playerId)} scooped ${sym}${ev.amount} from the Holiday pot!`;
    case 'SENT_TO_TIMEOUT':
      return `${pName(ev.playerId)} was sent to Time-Out!`;
    case 'EXITED_TIMEOUT': {
      const reasonMessages = {
        PAID_FINE: `${pName(ev.playerId)} paid ${sym}${TIMEOUT_FINE} and exited Time-Out!`,
        USED_CARD: `${pName(ev.playerId)} used a Free Pass to exit Time-Out!`,
        DOUBLES: `${pName(ev.playerId)} rolled doubles and exited Time-Out!`,
        THIRD_ATTEMPT_FINE: `${pName(ev.playerId)} paid ${sym}${TIMEOUT_FINE} on attempt 3 and exited Time-Out!`,
      };
      return reasonMessages[ev.reason];
    }
    case 'CARD_DRAWN':
      return `${pName(ev.playerId)} drew "${ev.title}": ${ev.description}`;
    case 'AUCTION_STARTED':
      return `Auction started for ${tName(ev.tileIndex)}!`;
    case 'AUCTION_BID':
      return `${pName(ev.playerId)} bid ${sym}${ev.amount} for ${tName(ev.tileIndex)}.`;
    case 'AUCTION_ENDED':
      return ev.winnerId
        ? `${pName(ev.winnerId)} won ${tName(ev.tileIndex)} for ${sym}${ev.price}!`
        : `No bids for ${tName(ev.tileIndex)}.`;
    case 'BUILDING_CHANGED':
      return `${pName(ev.playerId)} updated buildings at ${tName(ev.tileIndex)}.`;
    case 'MORTGAGE_CHANGED':
      return `${pName(ev.playerId)} ${ev.mortgaged ? 'mortgaged' : 'unmortgaged'} ${tName(ev.tileIndex)}.`;
    case 'TRADE_PROPOSED':
      return `${pName(ev.fromPlayerId)} offered a trade to ${pName(ev.toPlayerId)}.`;
    case 'TRADE_RESOLVED':
      return `Trade ${ev.status.toLowerCase()}.`;
    case 'PLAYER_BANKRUPT':
      return `${pName(ev.playerId)} went bankrupt!`;
    case 'GAME_ENDED':
      return `${pName(ev.winnerId)} won the game!`;
    default:
      return null;
  }
}

export function GameRoomView({
  room,
  state,
  playerId,
  isSpectator,
  eventsLog,
  latestToast,
  diceRolling,
  rollKey,
  displayedPositions,
  tokenMotions,
  tileFlashes,
  floatingDeltas,
  reactions,
  boardTilt,
  soundEnabled,
  darkMode,
  onToggleBoardTilt,
  onToggleSound,
  onToggleDarkMode,
  onAction,
  onSendChat,
  onSendReaction,
  onLeave,
}: GameRoomViewProps) {
  const [selectedTile, setSelectedTile] = useState<BoardTile | null>(null);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'properties' | 'log' | 'chat'>('properties');
  const [chatInput, setChatInput] = useState('');
  const [mutedIds, setMutedIds] = useState<string[]>([]);

  const sym = state.edition.currencySymbol;
  const currentId = getCurrentPlayerId(state);
  const me = state.players[playerId];

  const myPendingTrades = Object.values(state.pendingTrades).filter(
    (t) => t.status === 'PENDING' && (t.toPlayerId === playerId || t.fromPlayerId === playerId),
  );

  const myOwnedIndices = Object.entries(state.ownership)
    .filter(([, prop]) => prop.ownerId === playerId)
    .map(([idx]) => Number(idx))
    .sort((a, b) => a - b);

  const visibleChat: ChatMessage[] = room.chatHistory.filter((m) => !mutedIds.includes(m.senderId));

  const submitChat = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 p-2 sm:p-4">
      {/* Slim Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Tycoon Yatra
          </span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold tracking-wider text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {room.roomCode}
          </span>
          {isSpectator && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
              Spectator
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleBoardTilt}
            aria-pressed={boardTilt}
            aria-label="Toggle 3D board tilt"
            className={`flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
              boardTilt
                ? 'border-emerald-500/50 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <CubeIcon />
            <span className="hidden sm:inline">3D</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {soundEnabled ? <VolumeOnIcon /> : <VolumeOffIcon />}
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {darkMode ? <SunIcon /> : <MoonIcon />}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <LogOutIcon />
            <span>Leave</span>
          </button>
        </div>
      </header>

      {/* Player Strip with Live Location */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {state.turnOrder.map((pid) => {
          const p = state.players[pid];
          if (!p) return null;
          const isActive = pid === currentId;
          const posIdx = displayedPositions[pid] ?? p.position;
          const locName = state.edition.tiles[posIdx]?.name ?? 'Start';
          return (
            <div
              key={pid}
              style={{
                borderColor: isActive ? p.color : undefined,
              }}
              className={`flex min-w-[175px] shrink-0 items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2 transition ${
                isActive
                  ? 'bg-amber-50/90 shadow-md dark:bg-slate-800'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
              } ${p.bankrupt ? 'opacity-45' : ''}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerBadge name={p.name} color={p.color} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                    {p.name}
                    {pid === playerId ? ' (You)' : ''}
                  </p>
                  <p className="text-sm font-black text-emerald-700 dark:text-emerald-400">
                    {sym}
                    {p.cash}
                  </p>
                  <p className="truncate text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    At {locName}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end gap-0.5 text-[10px] font-bold">
                {isActive && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase text-white"
                    style={{ backgroundColor: p.color }}
                  >
                    Turn
                  </span>
                )}
                {p.inTimeout && (
                  <span className="rounded bg-amber-200 px-1.5 py-0.5 text-amber-950">
                    Time-Out
                  </span>
                )}
                {p.disconnected && !p.isBot && (
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-700">Offline</span>
                )}
                {p.isBot && (
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    Bot
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <GameBoard
            state={state}
            playerId={playerId}
            isSpectator={isSpectator}
            boardTilt={boardTilt}
            darkMode={darkMode}
            diceRolling={diceRolling}
            rollKey={rollKey}
            displayedPositions={displayedPositions}
            tokenMotions={tokenMotions}
            tileFlashes={tileFlashes}
            latestToast={latestToast}
            auctionDeadlineMs={room.auctionDeadlineMs}
            turnDeadlineMs={room.turnDeadlineMs}
            floatingDeltas={floatingDeltas}
            reactions={reactions}
            onSelectTile={setSelectedTile}
            onAction={onAction}
          />
        </div>

        {/* Clean Sidebar */}
        <aside className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-4 lg:max-h-[750px]">
          {!isSpectator && me && !me.bankrupt && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              {state.settings.tradingAllowed && (
                <button
                  type="button"
                  onClick={() => {
                    setTradeOpen(true);
                  }}
                  className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-600"
                >
                  <SwapIcon />
                  <span>Trade</span>
                </button>
              )}
              <div className="flex items-center gap-1">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`React ${emoji}`}
                    onClick={() => {
                      onSendReaction(emoji);
                    }}
                    className="flex min-h-[44px] min-w-[38px] cursor-pointer items-center justify-center rounded-xl bg-slate-100 text-base transition hover:scale-110 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-slate-700"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {myPendingTrades.length > 0 && (
            <div className="space-y-2">
              {myPendingTrades.map((trade) => {
                const fromName = state.players[trade.fromPlayerId]?.name ?? '';
                const toName = state.players[trade.toPlayerId]?.name ?? '';
                const isRecipient = trade.toPlayerId === playerId;
                return (
                  <div
                    key={trade.id}
                    className="space-y-2 rounded-2xl border border-amber-400/50 bg-amber-50 p-3 text-xs dark:bg-slate-800"
                  >
                    <p className="font-black text-slate-900 dark:text-white">
                      Trade: {fromName} ↔ {toName}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      Offers: {sym}
                      {trade.offer.cash}
                      {trade.offer.propertyIndices.length > 0
                        ? ` + ${trade.offer.propertyIndices.map((i) => state.edition.tiles[i]?.name).join(', ')}`
                        : ''}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      Wants: {sym}
                      {trade.request.cash}
                      {trade.request.propertyIndices.length > 0
                        ? ` + ${trade.request.propertyIndices.map((i) => state.edition.tiles[i]?.name).join(', ')}`
                        : ''}
                    </p>
                    <div className="flex gap-2">
                      {isRecipient ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onAction({
                                type: 'RESPOND_TRADE',
                                playerId,
                                tradeId: trade.id,
                                decision: 'ACCEPT',
                              });
                            }}
                            className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-600 font-black text-white hover:bg-emerald-500"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onAction({
                                type: 'RESPOND_TRADE',
                                playerId,
                                tradeId: trade.id,
                                decision: 'DECLINE',
                              });
                            }}
                            className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-rose-600 font-black text-white hover:bg-rose-500"
                          >
                            Decline
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onAction({
                              type: 'RESPOND_TRADE',
                              playerId,
                              tradeId: trade.id,
                              decision: 'CANCEL',
                            });
                          }}
                          className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-slate-200 font-bold text-slate-900 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
                        >
                          Cancel Offer
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Clean 3-Tab Switcher */}
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setActiveTab('properties');
              }}
              className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
                activeTab === 'properties'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <BriefcaseIcon />
              <span>Cities ({myOwnedIndices.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('log');
              }}
              className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
                activeTab === 'log'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ListIcon />
              <span>Feed</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('chat');
              }}
              className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
                activeTab === 'chat'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ChatIcon />
              <span>Chat</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1">
            {activeTab === 'properties' && (
              <div className="space-y-2">
                {myOwnedIndices.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No properties owned yet. Roll &amp; buy your first city!
                  </p>
                ) : (
                  myOwnedIndices.map((idx) => {
                    const tile = state.edition.tiles[idx];
                    const prop = state.ownership[idx];
                    if (!tile || !prop) return null;
                    const group = tile.groupId
                      ? state.edition.groups.find((g) => g.id === tile.groupId)
                      : undefined;
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/40"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTile(tile);
                          }}
                          className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2.5 text-left"
                        >
                          <span
                            className="h-6 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: group?.color ?? '#64748b' }}
                            aria-hidden="true"
                          />
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">
                              {group?.flag ? `${group.flag} ` : ''}
                              {tile.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {prop.mortgaged
                                ? 'Mortgaged'
                                : prop.hasPalace
                                  ? 'Grand Palace'
                                  : prop.houses > 0
                                    ? `${prop.houses} Homestay${prop.houses > 1 ? 's' : ''}`
                                    : `${sym}${tile.price ?? 0}`}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTile(tile);
                          }}
                          className="min-h-[44px] cursor-pointer rounded-xl bg-slate-100 px-3 text-[11px] font-bold text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          Manage
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'log' && (
              <ul className="space-y-1.5 text-xs">
                {eventsLog
                  .slice(-40)
                  .reverse()
                  .map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl bg-slate-50 px-3 py-2 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                    >
                      {item.text}
                    </li>
                  ))}
              </ul>
            )}

            {activeTab === 'chat' && (
              <div className="flex h-full flex-col justify-between gap-2">
                <ul className="space-y-1.5 text-xs">
                  {visibleChat.map((msg) => (
                    <li
                      key={msg.id}
                      className={`flex items-start justify-between gap-2 rounded-xl px-3 py-2 ${
                        msg.system
                          ? 'bg-amber-50 text-amber-900 dark:border dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100'
                          : 'bg-slate-50 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <span>
                        <strong>{msg.senderName}:</strong> {msg.text}
                      </span>
                      {!msg.system && msg.senderId !== playerId && (
                        <button
                          type="button"
                          onClick={() => {
                            setMutedIds((prev) => [...prev, msg.senderId]);
                          }}
                          className="shrink-0 cursor-pointer text-[10px] font-bold text-slate-400 hover:text-rose-500"
                        >
                          Mute
                        </button>
                      )}
                    </li>
                  ))}
                </ul>

                <form onSubmit={submitChat} className="flex gap-1.5 pt-2">
                  <input
                    type="text"
                    maxLength={300}
                    value={chatInput}
                    onChange={(e) => {
                      setChatInput(e.target.value);
                    }}
                    placeholder="Say something nice..."
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] cursor-pointer rounded-xl bg-amber-500 px-4 text-xs font-black text-slate-950 hover:bg-amber-400"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        </aside>
      </div>

      <PropertyModal
        tile={selectedTile}
        state={state}
        playerId={playerId}
        isSpectator={isSpectator}
        onAction={onAction}
        onClose={() => {
          setSelectedTile(null);
        }}
      />

      <TradeModal
        open={tradeOpen}
        state={state}
        playerId={playerId}
        onAction={onAction}
        onClose={() => {
          setTradeOpen(false);
        }}
      />
    </div>
  );
}
