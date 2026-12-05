'use client';

import {
  APP_NAME,
  BUILTIN_EDITIONS,
  MIX_IT_UP_EDITION_ID,
  type JoinRoomSuccess,
} from '@tycoon-yatra/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { HowToPlayModal } from '../components/HowToPlayModal';
import { MoonIcon, SunIcon, VolumeOffIcon, VolumeOnIcon } from '../components/Icons';
import { ProfileSelector } from '../components/ProfileSelector';
import { ServerWakeBanner } from '../components/ServerWakeBanner';
import { copyTextWithFallback } from '../lib/clipboard';
import {
  LAN_CONNECTION_CAUSES,
  createGameSocket,
  emitAck,
  fetchServerLanInfo,
  isLanModeConnection,
  isLocalHostname,
  resolveShareOrigin,
} from '../lib/socket';
import { soundEngine } from '../lib/sound';
import {
  loadPreferences,
  savePreferences,
  saveRoomSession,
  type LocalPreferences,
} from '../lib/storage';

export default function HomePage() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<LocalPreferences>(() => loadPreferences());
  const [joinCode, setJoinCode] = useState('');
  const [selectedEditionId, setSelectedEditionId] = useState('world-tour');
  const [howToOpen, setHowToOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLanError, setIsLanError] = useState(false);
  const [lanInviteUrl, setLanInviteUrl] = useState<string | null>(null);
  const [lanCopied, setLanCopied] = useState(false);
  const lanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const loaded = loadPreferences();
    setPrefs(loaded);
    soundEngine.setEnabled(loaded.soundEnabled);
    document.documentElement.classList.toggle('dark', loaded.darkMode);
    if (typeof window === 'undefined') return;
    if (!isLocalHostname(window.location.hostname)) {
      setLanInviteUrl(window.location.origin);
      return;
    }

    let cancelled = false;
    void fetchServerLanInfo().then((info) => {
      if (cancelled || !info.lanMode || !info.lanIp) return;
      setLanInviteUrl(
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
  }, []);

  const updatePrefs = (next: LocalPreferences) => {
    setPrefs(next);
    savePreferences(next);
    soundEngine.setEnabled(next.soundEnabled);
    document.documentElement.classList.toggle('dark', next.darkMode);
  };

  const connectAndEnter = async (
    event: 'room:quick_play' | 'room:create' | 'room:join',
    payload: unknown,
  ) => {
    if (!prefs.profile.name.trim()) {
      setError('Please enter your traveler name first.');
      return;
    }
    setBusy(true);
    setError(null);
    setIsLanError(false);
    const socket = createGameSocket();
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Timed out connecting to game server.'));
        }, 12000);
        socket.once('connect', () => {
          clearTimeout(timeout);
          resolve();
        });
        socket.once('connect_error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });

      const res = await emitAck<JoinRoomSuccess>(socket, event, payload);
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Could not enter room.');
        socket.disconnect();
        setBusy(false);
        return;
      }

      saveRoomSession({
        roomCode: res.data.roomCode,
        playerId: res.data.playerId,
        sessionToken: res.data.sessionToken,
      });
      socket.disconnect();
      router.push(`/room/${res.data.roomCode}`);
    } catch (err) {
      socket.disconnect();
      const lanActive = isLanModeConnection();
      setIsLanError(lanActive);
      setError(err instanceof Error ? err.message : 'Unable to connect to server.');
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-6 px-4 py-8">
      <ServerWakeBanner />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            {APP_NAME}
          </h1>
          <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
            World Tour Property Trading
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setHowToOpen(true);
            }}
            className="min-h-[44px] cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            How to Play
          </button>
          <button
            type="button"
            aria-label={prefs.soundEnabled ? 'Mute sound' : 'Enable sound'}
            onClick={() => {
              updatePrefs({ ...prefs, soundEnabled: !prefs.soundEnabled });
            }}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {prefs.soundEnabled ? <VolumeOnIcon /> : <VolumeOffIcon />}
          </button>
          <button
            type="button"
            aria-label={prefs.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => {
              updatePrefs({ ...prefs, darkMode: !prefs.darkMode });
            }}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {prefs.darkMode ? <SunIcon /> : <MoonIcon />}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="space-y-1.5 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
        >
          <p>{error}</p>
          {isLanError && (
            <div className="pt-1 text-xs font-medium">
              <p className="font-bold">Common LAN connection fixes:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {LAN_CONNECTION_CAUSES.map((cause) => (
                  <li key={cause}>{cause}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-12">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 md:col-span-6">
          <h2 className="font-display mb-4 text-lg font-bold text-slate-900 dark:text-white">
            1. Customize Traveler
          </h2>
          <ProfileSelector
            profile={prefs.profile}
            onChange={(profile) => {
              updatePrefs({ ...prefs, profile });
            }}
          />
        </section>

        <section className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 md:col-span-6">
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              2. Start Your Yatra
            </h2>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void connectAndEnter('room:quick_play', { profile: prefs.profile });
              }}
              className="min-h-[54px] w-full cursor-pointer rounded-2xl bg-amber-500 px-6 py-3.5 text-lg font-black text-slate-950 shadow-md transition hover:bg-amber-400 disabled:opacity-50"
            >
              {busy ? 'Joining...' : 'Play Now (Quick Play)'}
            </button>

            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
              <label
                htmlFor="home-edition-select"
                className="block text-xs font-extrabold uppercase text-slate-600 dark:text-slate-300"
              >
                Create Private Room
              </label>
              <div className="flex gap-2">
                <select
                  id="home-edition-select"
                  value={selectedEditionId}
                  onChange={(e) => {
                    setSelectedEditionId(e.target.value);
                  }}
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  {BUILTIN_EDITIONS.map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      {ed.name} ({ed.currencySymbol})
                    </option>
                  ))}
                  <option value={MIX_IT_UP_EDITION_ID}>Mix-It-Up (Random World) ($)</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void connectAndEnter('room:create', {
                      profile: prefs.profile,
                      settings: { privateRoom: true, editionId: selectedEditionId },
                    });
                  }}
                  className="min-h-[44px] cursor-pointer rounded-xl bg-emerald-700 px-5 text-sm font-black text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </div>

            {lanInviteUrl && (
              <div className="space-y-2 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-3.5 dark:border-emerald-700/60 dark:bg-emerald-950/40">
                <p className="text-xs font-extrabold uppercase text-emerald-900 dark:text-emerald-200">
                  Invite friends (LAN link)
                </p>
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  Share this address on the same Wi-Fi, or copy the direct room link after creating
                  a room:
                </p>
                <div className="flex gap-2">
                  <input
                    ref={lanInputRef}
                    type="text"
                    readOnly
                    aria-label="LAN game URL"
                    value={lanInviteUrl}
                    onFocus={(e) => {
                      e.currentTarget.select();
                    }}
                    className="min-h-[44px] flex-1 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-slate-900 dark:border-emerald-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextWithFallback(lanInviteUrl, lanInputRef.current).then((ok) => {
                        if (ok) {
                          setLanCopied(true);
                          setTimeout(() => {
                            setLanCopied(false);
                          }, 2000);
                        }
                      });
                    }}
                    className="min-h-[44px] cursor-pointer rounded-xl bg-emerald-700 px-4 text-xs font-black text-white hover:bg-emerald-600"
                  >
                    {lanCopied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (joinCode.trim().length >= 4) {
                  void connectAndEnter('room:join', {
                    roomCode: joinCode.trim().toUpperCase(),
                    profile: prefs.profile,
                  });
                }
              }}
              className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60"
            >
              <label
                htmlFor="join-code-input"
                className="block text-xs font-extrabold uppercase text-slate-600 dark:text-slate-300"
              >
                Join with Room Code
              </label>
              <div className="flex gap-2">
                <input
                  id="join-code-input"
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                  }}
                  placeholder="e.g. ABCDE"
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-black uppercase tracking-widest dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="submit"
                  disabled={busy || joinCode.trim().length < 4}
                  className="min-h-[44px] cursor-pointer rounded-xl bg-slate-900 px-5 text-sm font-black text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
                >
                  Join
                </button>
              </div>
            </form>
          </div>

          <p className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
            Free multiplayer · 2–8 travelers · No account required
          </p>
        </section>
      </div>

      <HowToPlayModal
        open={howToOpen}
        onClose={() => {
          setHowToOpen(false);
        }}
      />
    </main>
  );
}
