'use client';

import {
  APP_NAME,
  BUILTIN_EDITIONS,
  MIX_IT_UP_EDITION_ID,
  type JoinRoomSuccess,
} from '@tycoon-yatra/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { HowToPlayModal } from '../components/HowToPlayModal';
import { ProfileSelector } from '../components/ProfileSelector';
import { ServerWakeBanner } from '../components/ServerWakeBanner';
import { createGameSocket, emitAck } from '../lib/socket';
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
    const socket = createGameSocket();
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Server is taking a moment to wake up. Please try again.'));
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
      setError(err instanceof Error ? err.message : 'Unable to connect to server.');
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-6 px-4 py-8">
      <ServerWakeBanner />

      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-3xl" aria-hidden="true">
            🌍
          </span>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              {APP_NAME}
            </h1>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
              World Tour Property Trading
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setHowToOpen(true);
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            How to Play
          </button>
          <button
            type="button"
            onClick={() => {
              updatePrefs({ ...prefs, soundEnabled: !prefs.soundEnabled });
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {prefs.soundEnabled ? '🔊 On' : '🔇 Off'}
          </button>
          <button
            type="button"
            onClick={() => {
              updatePrefs({ ...prefs, darkMode: !prefs.darkMode });
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {prefs.darkMode ? '☀️' : '🌙'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Main Split Card */}
      <div className="grid gap-6 md:grid-cols-12">
        {/* Left: Traveler Profile */}
        <section className="rounded-3xl border-2 border-amber-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 md:col-span-6">
          <h2 className="mb-4 text-lg font-black text-slate-900 dark:text-white">
            1. Customize Traveler
          </h2>
          <ProfileSelector
            profile={prefs.profile}
            onChange={(profile) => {
              updatePrefs({ ...prefs, profile });
            }}
          />
        </section>

        {/* Right: Play Actions */}
        <section className="flex flex-col justify-between gap-4 rounded-3xl border-2 border-amber-300 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 md:col-span-6">
          <div className="space-y-4">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              2. Start Your Yatra
            </h2>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void connectAndEnter('room:quick_play', { profile: prefs.profile });
              }}
              className="min-h-[52px] w-full rounded-2xl bg-amber-500 px-6 py-3.5 text-lg font-black text-slate-950 shadow-md transition hover:bg-amber-400 disabled:opacity-50"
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
                  className="min-h-[44px] rounded-xl bg-indigo-600 px-4 text-sm font-black text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </div>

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
                  className="min-h-[44px] rounded-xl bg-emerald-500 px-5 text-sm font-black text-white hover:bg-emerald-400 disabled:opacity-50"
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
