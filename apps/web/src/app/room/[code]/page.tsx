'use client';

import {
  BOARD_TILE_COUNT,
  type BotDifficulty,
  type ChatMessage,
  type EmojiReaction,
  type GameAction,
  type GameEvent,
  type GameState,
  type JoinRoomSuccess,
  type RoomPublicState,
  type RoomSettings,
} from '@tycoon-yatra/shared';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { EndScreen } from '../../../components/EndScreen';
import type { FloatingDelta } from '../../../components/GameBoard';
import { GameRoomView, formatGameEvent } from '../../../components/GameRoomView';
import { LobbyView } from '../../../components/LobbyView';
import { ProfileSelector } from '../../../components/ProfileSelector';
import { ServerWakeBanner } from '../../../components/ServerWakeBanner';
import {
  LAN_CONNECTION_CAUSES,
  createGameSocket,
  emitAck,
  getServerUrl,
  isLanModeConnection,
} from '../../../lib/socket';
import { soundEngine } from '../../../lib/sound';
import {
  clearRoomSession,
  loadPreferences,
  loadRoomSession,
  savePreferences,
  saveRoomSession,
  type LocalPreferences,
} from '../../../lib/storage';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = params.code.toUpperCase();

  const [prefs, setPrefs] = useState<LocalPreferences>(() => loadPreferences());
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [playerId, setPlayerId] = useState<string>('');
  const [isSpectator, setIsSpectator] = useState(false);
  const [needsProfileConfirm, setNeedsProfileConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lanConnectError, setLanConnectError] = useState<string | null>(null);
  const [eventsLog, setEventsLog] = useState<Array<{ id: string; text: string }>>([]);
  const [latestToast, setLatestToast] = useState<string | null>(null);
  const [diceRolling, setDiceRolling] = useState(false);
  const [displayedPositions, setDisplayedPositions] = useState<Record<string, number>>({});
  const [floatingDeltas, setFloatingDeltas] = useState<FloatingDelta[]>([]);
  const [reactions, setReactions] = useState<EmojiReaction[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const eventSeqRef = useRef(0);
  const hopTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(() => {
    const loaded = loadPreferences();
    setPrefs(loaded);
    soundEngine.setEnabled(loaded.soundEnabled);
    document.documentElement.classList.toggle('dark', loaded.darkMode);
  }, []);

  const updatePrefs = (next: LocalPreferences) => {
    setPrefs(next);
    savePreferences(next);
    soundEngine.setEnabled(next.soundEnabled);
    document.documentElement.classList.toggle('dark', next.darkMode);
  };

  const pushFloatingDelta = useCallback((pid: string, amount: number) => {
    const id = `${Date.now()}-${Math.random()}`;
    setFloatingDeltas((prev) => [...prev, { id, playerId: pid, amount }]);
    setTimeout(() => {
      setFloatingDeltas((prev) => prev.filter((d) => d.id !== id));
    }, 1700);
  }, []);

  const animateTokenHop = useCallback((pid: string, from: number, to: number, steps: number) => {
    if (steps <= 0 || steps > 12) {
      setDisplayedPositions((prev) => ({ ...prev, [pid]: to }));
      return;
    }
    for (let s = 1; s <= steps; s++) {
      const targetTile = (from + s) % BOARD_TILE_COUNT;
      const t = setTimeout(() => {
        setDisplayedPositions((prev) => ({ ...prev, [pid]: targetTile }));
        soundEngine.playHop();
      }, s * 105);
      hopTimersRef.current.push(t);
    }
  }, []);

  const handleIncomingEvents = useCallback(
    (events: GameEvent[], nextState: GameState) => {
      const formatted: Array<{ id: string; text: string }> = [];
      let hadMoveEvent = false;

      for (const ev of events) {
        eventSeqRef.current += 1;
        const text = formatGameEvent(ev, nextState);
        if (text) {
          formatted.push({ id: `ev-${eventSeqRef.current}`, text });
        }

        if (ev.type === 'DICE_ROLLED') {
          setDiceRolling(true);
          soundEngine.playDiceRoll();
          setTimeout(() => {
            setDiceRolling(false);
          }, 560);
        } else if (ev.type === 'PLAYER_MOVED') {
          hadMoveEvent = true;
          animateTokenHop(ev.playerId, ev.from, ev.to, ev.steps);
        } else if (ev.type === 'PASSED_START') {
          soundEngine.playCashGain();
          pushFloatingDelta(ev.playerId, ev.amount);
        } else if (ev.type === 'PROPERTY_BOUGHT') {
          soundEngine.playBuy();
          pushFloatingDelta(ev.playerId, -ev.price);
        } else if (ev.type === 'RENT_PAID') {
          soundEngine.playCashLoss();
          pushFloatingDelta(ev.fromPlayerId, -ev.amount);
          pushFloatingDelta(ev.toPlayerId, ev.amount);
        } else if (ev.type === 'TAX_PAID') {
          soundEngine.playCashLoss();
          pushFloatingDelta(ev.playerId, -ev.amount);
        } else if (ev.type === 'AUCTION_BID') {
          soundEngine.playBid();
        } else if (ev.type === 'SENT_TO_TIMEOUT') {
          soundEngine.playTimeout();
        } else if (ev.type === 'GAME_ENDED') {
          soundEngine.playWin();
        }
      }

      if (!hadMoveEvent) {
        const synced: Record<string, number> = {};
        for (const p of Object.values(nextState.players)) {
          synced[p.id] = p.position;
        }
        setDisplayedPositions(synced);
      }

      if (formatted.length > 0) {
        setEventsLog((prev) => [...prev, ...formatted].slice(-120));
        const last = formatted[formatted.length - 1];
        if (last) setLatestToast(last.text);
      }
    },
    [animateTokenHop, pushFloatingDelta],
  );

  const connectAndJoin = useCallback(
    (profileToUse: LocalPreferences['profile'], existingToken?: string) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
      const socket = createGameSocket();
      socketRef.current = socket;

      socket.on('room:state', (nextRoom: RoomPublicState) => {
        setRoom(nextRoom);
      });

      socket.on('game:state', (payload: { state: GameState; events: GameEvent[] }) => {
        setGameState(payload.state);
        if (payload.events.length > 0) {
          handleIncomingEvents(payload.events, payload.state);
        } else {
          const synced: Record<string, number> = {};
          for (const p of Object.values(payload.state.players)) {
            synced[p.id] = p.position;
          }
          setDisplayedPositions(synced);
        }
      });

      socket.on('chat:message', (msg: ChatMessage) => {
        setRoom((prev) =>
          prev ? { ...prev, chatHistory: [...prev.chatHistory, msg].slice(-50) } : prev,
        );
      });

      socket.on('chat:reaction', (react: EmojiReaction) => {
        setReactions((prev) => [...prev, react]);
        setTimeout(() => {
          setReactions((prev) => prev.filter((r) => r.id !== react.id));
        }, 1700);
      });

      socket.on('game:error', (payload: { message: string }) => {
        setErrorMsg(payload.message);
        setTimeout(() => {
          setErrorMsg(null);
        }, 4000);
      });

      socket.on('room:kicked', () => {
        clearRoomSession(roomCode);
        router.push('/');
      });

      socket.on('connect_error', (err: Error) => {
        if (isLanModeConnection()) {
          setLanConnectError(`Cannot reach game server at ${getServerUrl()} (${err.message}).`);
        }
      });

      socket.on('connect', () => {
        setLanConnectError(null);
        const stored = loadRoomSession(roomCode);
        void emitAck<JoinRoomSuccess>(socket, 'room:join', {
          roomCode,
          profile: profileToUse,
          sessionToken: existingToken ?? stored?.sessionToken,
        }).then((res) => {
          if (!res.ok || !res.data) {
            setErrorMsg(res.error ?? 'Could not join room.');
            return;
          }
          setPlayerId(res.data.playerId);
          setIsSpectator(res.data.isSpectator);
          setRoom(res.data.roomState);
          if (!res.data.isSpectator) {
            saveRoomSession({
              roomCode: res.data.roomCode,
              playerId: res.data.playerId,
              sessionToken: res.data.sessionToken,
            });
          }
          setNeedsProfileConfirm(false);
        });
      });
    },
    [handleIncomingEvents, roomCode, router],
  );

  useEffect(() => {
    const stored = loadRoomSession(roomCode);
    const loadedPrefs = loadPreferences();
    if (stored) {
      connectAndJoin(loadedPrefs.profile, stored.sessionToken);
    } else {
      setNeedsProfileConfirm(true);
    }
    return () => {
      for (const t of hopTimersRef.current) clearTimeout(t);
      hopTimersRef.current = [];
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [connectAndJoin, roomCode]);

  const sendRoomEvent = (event: string, payload?: unknown) => {
    const socket = socketRef.current;
    if (!socket) return;
    void emitAck(socket, event, payload).then((res) => {
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
        setTimeout(() => {
          setErrorMsg(null);
        }, 4000);
      }
    });
  };

  const handleLeave = () => {
    const socket = socketRef.current;
    if (socket) {
      socket.emit('room:leave');
      socket.disconnect();
    }
    clearRoomSession(roomCode);
    router.push('/');
  };

  if (needsProfileConfirm) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-4">
        <ServerWakeBanner />
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <h1 className="font-display mb-1 text-2xl font-bold text-slate-900 dark:text-white">
            Join Room {roomCode}
          </h1>
          <p className="mb-4 text-xs text-slate-600 dark:text-slate-300">
            Pick your traveler name and color before boarding.
          </p>
          <ProfileSelector
            profile={prefs.profile}
            onChange={(profile) => {
              updatePrefs({ ...prefs, profile });
            }}
          />
          {errorMsg && (
            <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
              {errorMsg}
            </p>
          )}
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={() => {
                router.push('/');
              }}
              className="min-h-[44px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold dark:border-slate-700"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                connectAndJoin(prefs.profile);
              }}
              className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-amber-500 px-4 text-sm font-black text-slate-950 hover:bg-amber-400"
            >
              Join Room
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-4 text-center">
        <ServerWakeBanner />
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md dark:border-slate-800 dark:bg-slate-900">
          <p className="font-display text-base font-bold text-slate-900 dark:text-white">
            Entering Room {roomCode}...
          </p>
          {lanConnectError && (
            <div className="mt-3 space-y-1.5 rounded-2xl border border-rose-300 bg-rose-50 p-3 text-left text-xs text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
              <p className="font-bold">{lanConnectError}</p>
              <p className="font-semibold">Common LAN connection causes:</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {LAN_CONNECTION_CAUSES.map((cause) => (
                  <li key={cause}>{cause}</li>
                ))}
              </ul>
            </div>
          )}
          {errorMsg && (
            <div className="mt-3 space-y-3">
              <p className="text-sm font-bold text-rose-600">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  router.push('/');
                }}
                className="min-h-[44px] cursor-pointer rounded-xl bg-amber-500 px-4 text-sm font-black text-slate-950"
              >
                Return Home
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen pb-8">
      {errorMsg && (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-rose-400 bg-rose-600 px-4 py-2.5 text-sm font-black text-white shadow-xl"
        >
          {errorMsg}
        </div>
      )}

      {lanConnectError && (
        <div
          role="alert"
          className="mx-auto mt-3 max-w-2xl space-y-1 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 shadow-sm dark:border-rose-700 dark:bg-rose-950/70 dark:text-rose-200"
        >
          <p className="font-bold">{lanConnectError}</p>
          <p className="font-semibold">Common LAN connection causes:</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {LAN_CONNECTION_CAUSES.map((cause) => (
              <li key={cause}>{cause}</li>
            ))}
          </ul>
        </div>
      )}

      {room.status === 'LOBBY' || !gameState ? (
        <LobbyView
          room={room}
          playerId={playerId}
          onUpdateSettings={(settings: Partial<RoomSettings>) => {
            sendRoomEvent('room:update_settings', { settings });
          }}
          onToggleReady={(ready: boolean) => {
            sendRoomEvent('room:ready', { ready });
          }}
          onAddBot={(difficulty: BotDifficulty) => {
            sendRoomEvent('room:add_bot', { difficulty });
          }}
          onRemoveBot={(botId: string) => {
            sendRoomEvent('room:remove_bot', { botId });
          }}
          onKickPlayer={(targetPlayerId: string) => {
            sendRoomEvent('room:kick', { targetPlayerId });
          }}
          onStartGame={(force: boolean) => {
            sendRoomEvent('room:start', { force });
          }}
          onLeave={handleLeave}
        />
      ) : gameState.phase === 'GAME_OVER' ? (
        <EndScreen
          state={gameState}
          isHost={room.hostId === playerId}
          onRematch={() => {
            sendRoomEvent('room:rematch');
          }}
          onLeave={handleLeave}
        />
      ) : (
        <GameRoomView
          room={room}
          state={gameState}
          playerId={playerId}
          isSpectator={isSpectator}
          eventsLog={eventsLog}
          latestToast={latestToast}
          diceRolling={diceRolling}
          displayedPositions={displayedPositions}
          floatingDeltas={floatingDeltas}
          reactions={reactions}
          boardTilt={prefs.boardTilt}
          soundEnabled={prefs.soundEnabled}
          darkMode={prefs.darkMode}
          onToggleBoardTilt={() => {
            updatePrefs({ ...prefs, boardTilt: !prefs.boardTilt });
          }}
          onToggleSound={() => {
            updatePrefs({ ...prefs, soundEnabled: !prefs.soundEnabled });
          }}
          onToggleDarkMode={() => {
            updatePrefs({ ...prefs, darkMode: !prefs.darkMode });
          }}
          onAction={(action: GameAction) => {
            sendRoomEvent('game:action', action);
          }}
          onSendChat={(text: string) => {
            sendRoomEvent('chat:send', { text });
          }}
          onSendReaction={(emoji: string) => {
            sendRoomEvent('chat:react', { emoji });
          }}
          onLeave={handleLeave}
        />
      )}
    </main>
  );
}
