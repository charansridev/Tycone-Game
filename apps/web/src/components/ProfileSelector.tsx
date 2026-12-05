'use client';

import { PLAYER_COLORS, type PlayerProfile } from '@tycoon-yatra/shared';
import { PlayerBadge, getInitials } from './PlayerBadge';

interface ProfileSelectorProps {
  profile: PlayerProfile;
  onChange: (next: PlayerProfile) => void;
}

export function ProfileSelector({ profile, onChange }: ProfileSelectorProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
        <PlayerBadge name={profile.name || 'Traveler'} color={profile.color} size="md" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Board Marker Preview
          </p>
          <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
            {profile.name.trim() || 'Traveler'}
          </p>
        </div>
      </div>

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
            const nextName = e.target.value;
            onChange({
              ...profile,
              name: nextName,
              avatar: getInitials(nextName || 'Traveler'),
            });
          }}
          placeholder="Enter nickname..."
          className="min-h-[44px] w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-2 text-base font-semibold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </div>

      <div>
        <span className="mb-2 block text-sm font-bold text-slate-700 dark:text-slate-200">
          Pick Marker Color
        </span>
        <div className="flex flex-wrap gap-2.5">
          {PLAYER_COLORS.map((color) => {
            const selected = profile.color === color;
            return (
              <button
                key={color}
                type="button"
                aria-label={`Select color ${color}`}
                aria-pressed={selected}
                onClick={() => {
                  onChange({
                    ...profile,
                    color,
                    avatar: getInitials(profile.name || 'Traveler'),
                  });
                }}
                style={{ backgroundColor: color }}
                className={`min-h-[44px] min-w-[44px] cursor-pointer rounded-full border-4 transition ${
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
