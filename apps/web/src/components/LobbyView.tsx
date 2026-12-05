'use client';

import {
  BUILTIN_EDITIONS,
  BUILTIN_EDITION_MAP,
  MIX_IT_UP_EDITION_ID,
  generateMixItUpEdition,
  type BotDifficulty,
  type RoomPublicState,
  type RoomSettings,
} from '@tycoon-yatra/shared';
import { useEffect, useRef, useState } from 'react';
import { copyTextWithFallback } from '../lib/clipboard';
import { fetchServerLanInfo, isLocalHostname, resolveShareOrigin } from '../lib/socket';
import { BoardPreview } from './BoardPreview';
import { SlidersIcon } from './Icons';
import { PlayerBadge } from './PlayerBadge';

interface LobbyViewProps {
  room: RoomPublicState;
  playerId: string;
  onUpdateSettings: (partial: Partial<RoomSettings>) => void;
  onToggleReady: (ready: boolean) => void;
  onAddBot: (difficulty: BotDifficulty) => void;
  onRemoveBot: (botId: string) => void;
  onKickPlayer: (targetId: string) => void;
  onStartGame: (force: boolean) => void;
  onLeave: () => void;
}

export function LobbyView({
  room,
  playerId,
  onUpdateSettings,
  onToggleReady,
  onAddBot,
  onRemoveBot,
  onKickPlayer,
  onStartGame,
  onLeave,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const [lanShareOrigin, setLanShareOrigin] = useState<string | null>(null);
  const [serverLanIp, setServerLanIp] = useState<string | null>(null);
  const [botDiff, setBotDiff] = useState<BotDifficulty>('medium');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const inviteInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isLocalHostname(window.location.hostname)) {
      setLanShareOrigin(window.location.origin);
      return;
    }

    let cancelled = false;
    void fetchServerLanInfo().then((info) => {
      if (cancelled || !info.lanMode || !info.lanIp) return;
      setServerLanIp(info.lanIp);
      setLanShareOrigin(
        resolveShareOrigin({
          currentOrigin: window.location.origin,
          currentHostname: window.location.hostname,
          currentProtocol: window.location.protocol,
          currentPort: window.location.port,
          lanIp: info.lanIp,
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [room.roomCode]);

  const me = room.members.find((m) => m.id === playerId);
  const isHost = me?.isHost ?? false;
  const selectedEdition =
    room.settings.editionId === MIX_IT_UP_EDITION_ID
      ? generateMixItUpEdition(2026)
      : (BUILTIN_EDITION_MAP[room.settings.editionId] ?? BUILTIN_EDITIONS[0]);

  const allOthersReady = room.members.filter((m) => !m.isHost && !m.isBot).every((m) => m.ready);
  const canStart = room.members.length >= 2 && (allOthersReady || room.settings.fillBots);

  const shareOrigin =
    lanShareOrigin ??
    (typeof window !== 'undefined'
      ? resolveShareOrigin({
          currentOrigin: window.location.origin,
          currentHostname: window.location.hostname,
          currentProtocol: window.location.protocol,
          currentPort: window.location.port,
          lanIp: serverLanIp,
        })
      : '');
  const shareUrl = `${shareOrigin}/room/${room.roomCode}`;
  const lanShareUrl = lanShareOrigin ? `${lanShareOrigin}/room/${room.roomCode}` : null;

  const copyInvite = async () => {
    const ok = await copyTextWithFallback(lanShareUrl ?? shareUrl, inviteInputRef.current);
    if (ok) {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-md dark:border-slate-800 dark:bg-slate-900">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
            Departure Lounge
          </p>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
              Room {room.roomCode}
            </h1>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {room.settings.privateRoom ? 'Private' : 'Public'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void copyInvite();
            }}
            className="min-h-[44px] cursor-pointer rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/60 dark:bg-amber-500/15 dark:text-amber-200"
          >
            {copied ? 'Link Copied!' : 'Copy Invite Link'}
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[44px] cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Leave
          </button>
        </div>
      </div>

      {lanShareUrl && (
        <div className="space-y-2 rounded-3xl border border-emerald-300 bg-emerald-50/90 p-4 shadow-sm dark:border-emerald-700/60 dark:bg-emerald-950/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-100">
              Invite friends on your Wi-Fi
            </h2>
            <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 text-xs font-black tracking-wider text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200">
              Code: {room.roomCode}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={inviteInputRef}
              type="text"
              readOnly
              aria-label="Invite friends link"
              value={lanShareUrl}
              onFocus={(e) => {
                e.currentTarget.select();
              }}
              className="min-h-[44px] min-w-[200px] flex-1 rounded-xl border border-emerald-300 bg-white px-3 text-sm font-bold text-slate-900 dark:border-emerald-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => {
                void copyInvite();
              }}
              className="min-h-[44px] cursor-pointer rounded-xl bg-emerald-700 px-4 text-sm font-black text-white hover:bg-emerald-600"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Travelers & Start */}
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Travelers ({room.members.length}/{room.settings.maxPlayers})
            </h2>
            {isHost && room.members.length < room.settings.maxPlayers && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Bot difficulty"
                  value={botDiff}
                  onChange={(e) => {
                    setBotDiff(e.target.value as BotDifficulty);
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    onAddBot(botDiff);
                  }}
                  className="min-h-[44px] cursor-pointer rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                >
                  + Bot
                </button>
              </div>
            )}
          </div>

          <ul className="space-y-2">
            {room.members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerBadge name={m.name} color={m.color} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-bold text-slate-900 dark:text-white">
                        {m.name}
                      </span>
                      {m.id === playerId && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                          YOU
                        </span>
                      )}
                      {m.isHost && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-black text-indigo-800 dark:bg-indigo-500/25 dark:text-indigo-200">
                          HOST
                        </span>
                      )}
                      {m.isBot && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black uppercase text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                          BOT
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                      m.ready
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.ready ? 'Ready' : 'Waiting'}
                  </span>
                  {isHost && !m.isHost && (
                    <button
                      type="button"
                      onClick={() => {
                        if (m.isBot) onRemoveBot(m.id);
                        else onKickPlayer(m.id);
                      }}
                      aria-label={`Remove ${m.name}`}
                      className="min-h-[44px] min-w-[44px] cursor-pointer rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-2 pt-2">
            {!isHost && me && (
              <button
                type="button"
                onClick={() => {
                  onToggleReady(!me.ready);
                }}
                className={`min-h-[48px] w-full cursor-pointer rounded-2xl px-4 py-3 text-base font-black transition ${
                  me.ready
                    ? 'bg-slate-200 text-slate-800 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-100'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                {me.ready ? 'Cancel Ready' : 'I’m Ready!'}
              </button>
            )}

            {isHost && (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={() => {
                    onStartGame(false);
                  }}
                  className="min-h-[50px] w-full cursor-pointer rounded-2xl bg-amber-500 px-4 py-3 text-base font-black text-slate-950 shadow-md transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Start World Tour
                </button>
                {!allOthersReady && room.members.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      onStartGame(true);
                    }}
                    className="min-h-[44px] w-full cursor-pointer rounded-xl border border-amber-400 px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40"
                  >
                    Force Start (ignore unready)
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Edition + Quick Presets + Collapsible Advanced Rules */}
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Board &amp; Rules
            </h2>
            {!isHost && (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Host controls rules
              </span>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="edition-select"
              className="block text-sm font-bold text-slate-700 dark:text-slate-200"
            >
              Board Edition
            </label>
            <select
              id="edition-select"
              disabled={!isHost}
              value={room.settings.editionId}
              onChange={(e) => {
                onUpdateSettings({ editionId: e.target.value });
              }}
              className="min-h-[44px] w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {BUILTIN_EDITIONS.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.name} ({ed.currencySymbol})
                </option>
              ))}
              <option value={MIX_IT_UP_EDITION_ID}>Mix-It-Up (Random World) ($)</option>
            </select>
            {selectedEdition && <BoardPreview edition={selectedEdition} />}
          </div>

          {/* Quick Rule Presets for Hosts */}
          {isHost && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({
                    startingCash: 1500,
                    roundLimit: 0,
                    turnTimerSeconds: 0,
                    vacationCash: false,
                  });
                }}
                className="min-h-[44px] cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-800"
              >
                Classic Rules
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({
                    startingCash: 2000,
                    roundLimit: 25,
                    turnTimerSeconds: 45,
                  });
                }}
                className="min-h-[44px] cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-800"
              >
                Fast 25-Round Match
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({
                    vacationCash: true,
                    doubleRentOnFullSet: true,
                  });
                }}
                className="min-h-[44px] cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-800"
              >
                Holiday Tax Pot
              </button>
            </div>
          )}

          {/* Collapsible Advanced Settings */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => {
                setShowAdvanced((v) => !v);
              }}
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-between px-4 py-2 text-sm font-extrabold text-slate-800 dark:text-slate-100"
            >
              <span className="flex items-center gap-2">
                <SlidersIcon />
                <span>Customize All Rules (17 settings)</span>
              </span>
              <span className="text-xs text-slate-500">{showAdvanced ? 'Hide ▲' : 'Show ▼'}</span>
            </button>

            {showAdvanced && (
              <div className="space-y-4 border-t border-slate-200 p-4 dark:border-slate-800">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Max Players
                    <select
                      disabled={!isHost}
                      value={room.settings.maxPlayers}
                      onChange={(e) => {
                        onUpdateSettings({ maxPlayers: Number(e.target.value) });
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n} Players
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Starting Cash
                    <select
                      disabled={!isHost}
                      value={room.settings.startingCash}
                      onChange={(e) => {
                        onUpdateSettings({ startingCash: Number(e.target.value) });
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {[800, 1200, 1500, 2000, 2500, 3000].map((v) => (
                        <option key={v} value={v}>
                          {selectedEdition?.currencySymbol ?? '$'}
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Start Bonus
                    <select
                      disabled={!isHost}
                      value={room.settings.startSalary}
                      onChange={(e) => {
                        onUpdateSettings({ startSalary: Number(e.target.value) });
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {[0, 100, 200, 300, 400].map((v) => (
                        <option key={v} value={v}>
                          {selectedEdition?.currencySymbol ?? '$'}
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Turn Timer (sec)
                    <select
                      disabled={!isHost}
                      value={room.settings.turnTimerSeconds}
                      onChange={(e) => {
                        onUpdateSettings({ turnTimerSeconds: Number(e.target.value) });
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {[0, 30, 45, 60, 90, 120].map((v) => (
                        <option key={v} value={v}>
                          {v === 0 ? 'Off' : `${v}s`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Round Limit
                    <select
                      disabled={!isHost}
                      value={room.settings.roundLimit}
                      onChange={(e) => {
                        onUpdateSettings({ roundLimit: Number(e.target.value) });
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold disabled:opacity-70 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {[0, 15, 25, 40, 60, 100].map((v) => (
                        <option key={v} value={v}>
                          {v === 0 ? 'Unlimited' : `${v} Rounds`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['doubleRentOnFullSet', 'x2 Rent on Full Country Set'],
                      ['auctionUnbought', 'Auction Unbought Properties'],
                      ['evenBuild', 'Even-Build Rule'],
                      ['vacationCash', 'Holiday Cash Pot (Taxes & Fees)'],
                      ['noRentInTimeout', 'No Rent While in Time-Out'],
                      ['mortgageAllowed', 'Mortgage Allowed'],
                      ['tradingAllowed', 'Trading Allowed'],
                      ['randomizePlayerOrder', 'Randomize Turn Order'],
                      ['limitedBuildings', 'Limited Homestays & Palaces'],
                      ['privateRoom', 'Private Room (Invite Only)'],
                      ['fillBots', 'Fill Empty Seats with Bots'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        disabled={!isHost}
                        checked={room.settings[key]}
                        onChange={(e) => {
                          onUpdateSettings({ [key]: e.target.checked });
                        }}
                        className="h-5 w-5 accent-amber-500 disabled:opacity-60"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
