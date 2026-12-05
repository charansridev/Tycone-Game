import { PLAYER_COLORS, TOKEN_AVATARS, type PlayerProfile } from '@tycoon-yatra/shared';

export interface LocalPreferences {
  profile: PlayerProfile;
  soundEnabled: boolean;
  darkMode: boolean;
  boardTilt: boolean;
}

const PREFS_KEY = 'tycoon_yatra_prefs_v1';
const SESSION_PREFIX = 'tycoon_yatra_session_';

const DEFAULT_PREFS: LocalPreferences = {
  profile: {
    name: 'Traveler',
    avatar: TOKEN_AVATARS[0],
    color: PLAYER_COLORS[0],
  },
  soundEnabled: true,
  darkMode: false,
  boardTilt: true,
};

export function loadPreferences(): LocalPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      profile: {
        name: (parsed.profile?.name ?? '').trim() || DEFAULT_PREFS.profile.name,
        avatar: parsed.profile?.avatar || DEFAULT_PREFS.profile.avatar,
        color: parsed.profile?.color || DEFAULT_PREFS.profile.color,
      },
      soundEnabled: parsed.soundEnabled ?? true,
      darkMode: parsed.darkMode ?? false,
      boardTilt: parsed.boardTilt ?? true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: LocalPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export interface StoredRoomSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export function loadRoomSession(roomCode: string): StoredRoomSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${SESSION_PREFIX}${roomCode.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRoomSession>;
    if (parsed.roomCode && parsed.playerId && parsed.sessionToken) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveRoomSession(session: StoredRoomSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${SESSION_PREFIX}${session.roomCode.toUpperCase()}`,
      JSON.stringify(session),
    );
  } catch {
    // Ignore
  }
}

export function clearRoomSession(roomCode: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${SESSION_PREFIX}${roomCode.toUpperCase()}`);
  } catch {
    // Ignore
  }
}
