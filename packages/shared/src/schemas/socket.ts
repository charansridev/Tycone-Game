import { z } from 'zod';
import { GameActionSchema } from './actions.js';
import { RoomSettingsSchema } from './settings.js';

export const BotDifficultySchema = z.enum(['easy', 'medium', 'hard']);

export const PlayerProfileSchema = z.object({
  name: z.string().trim().min(1).max(24),
  avatar: z.string().min(1).max(8),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;

export const RoomCreatePayloadSchema = z.object({
  profile: PlayerProfileSchema,
  settings: RoomSettingsSchema.partial().optional(),
});

export const RoomJoinPayloadSchema = z.object({
  roomCode: z.string().trim().min(4).max(8),
  profile: PlayerProfileSchema,
  sessionToken: z.string().min(8).max(128).optional(),
});

export const RoomQuickPlayPayloadSchema = z.object({
  profile: PlayerProfileSchema,
});

export const RoomReadyPayloadSchema = z.object({
  ready: z.boolean(),
});

export const RoomUpdateSettingsPayloadSchema = z.object({
  settings: RoomSettingsSchema.partial(),
});

export const RoomKickPayloadSchema = z.object({
  targetPlayerId: z.string().min(1),
});

export const RoomAddBotPayloadSchema = z.object({
  difficulty: BotDifficultySchema.default('medium'),
});

export const RoomRemoveBotPayloadSchema = z.object({
  botId: z.string().min(1),
});

export const RoomStartPayloadSchema = z.object({
  force: z.boolean().optional(),
});

export const ChatSendPayloadSchema = z.object({
  text: z.string().trim().min(1).max(300),
});

export const ChatReactPayloadSchema = z.object({
  emoji: z.string().trim().min(1).max(8),
});

export const ClientGameActionPayloadSchema = GameActionSchema;

export interface LobbyMember {
  id: string;
  name: string;
  avatar: string;
  color: string;
  ready: boolean;
  isHost: boolean;
  isBot: boolean;
  botDifficulty?: 'easy' | 'medium' | 'hard';
  connected: boolean;
}

export interface SpectatorInfo {
  id: string;
  name: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface EmojiReaction {
  id: string;
  playerId: string;
  emoji: string;
  timestamp: number;
}

export interface RoomPublicState {
  roomCode: string;
  status: 'LOBBY' | 'IN_GAME' | 'ENDED';
  hostId: string;
  settings: z.infer<typeof RoomSettingsSchema>;
  members: LobbyMember[];
  spectators: SpectatorInfo[];
  chatHistory: ChatMessage[];
  turnDeadlineMs: number | null;
  auctionDeadlineMs: number | null;
}

export interface JoinRoomSuccess {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  isSpectator: boolean;
  roomState: RoomPublicState;
}
