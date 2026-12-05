'use client';

import { PLAYER_COLORS, TOKEN_AVATARS, type PlayerProfile } from '@tycoon-yatra/shared';

interface ProfileSelectorProps {
  profile: PlayerProfile;
  onChange: (next: PlayerProfile) => void;
}

export function ProfileSelector({ profile, onChange }: ProfileSelectorProps) {
  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor="player-name-input"
          className="mb-1.5 block text-sm font-bold text-slate-700 dark:text-slate-200"
        >
          Your Traveler Name
        </label>
        <input
          id="player-name-input"
          type="text"
          maxLength={24}
          value={profile.name}
          onChange={(e) => {
            onChange({ ...profile, name: e.target.value });
          }}
          placeholder="Enter nickname..."
          className="min-h-[44px] w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-2 text-base font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-bold text-slate-700 dark:text-slate-200">
          Pick Mascot Token
        </span>
        <div className="grid grid-cols-6 gap-2">
          {TOKEN_AVATARS.map((avatar) => {
            const selected = profile.avatar === avatar;
            return (
              <button
                key={avatar}
                type="button"
                aria-label={`Select token ${avatar}`}
                aria-pressed={selected}
                onClick={() => {
                  onChange({ ...profile, avatar });
                }}
                className={`flex min-h-[44px] items-center justify-center rounded-xl border-2 text-2xl transition ${
                  selected
                    ? 'scale-105 border-amber-500 bg-amber-100 shadow-sm dark:bg-amber-900/40'
                    : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-700 dark:bg-slate-800'
                }`}
              >
                {avatar}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-bold text-slate-700 dark:text-slate-200">
          Token Color
        </span>
        <div className="flex flex-wrap gap-2">
          {PLAYER_COLORS.map((color) => {
            const selected = profile.color === color;
            return (
              <button
                key={color}
                type="button"
                aria-label={`Select color ${color}`}
                aria-pressed={selected}
                onClick={() => {
                  onChange({ ...profile, color });
                }}
                style={{ backgroundColor: color }}
                className={`min-h-[44px] min-w-[44px] rounded-full border-4 transition ${
                  selected
                    ? 'scale-110 border-slate-900 ring-2 ring-amber-400 dark:border-white'
                    : 'border-white/80 opacity-85 hover:opacity-100 dark:border-slate-800'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
