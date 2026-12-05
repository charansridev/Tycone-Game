import type { ChatMessage, GameState, RoomSettings } from '@tycoon-yatra/shared';

export interface ServerMember {
  id: string;
  name: string;
  avatar: string;
  color: string;
  ready: boolean;
  isHost: boolean;
  isBot: boolean;
  botDifficulty?: 'easy' | 'medium' | 'hard';
  sessionToken: string;
  socketId: string | null;
  connected: boolean;
  disconnectTimer?: ReturnType<typeof setTimeout>;
  autoPlayTimer?: ReturnType<typeof setTimeout>;
}

export interface ServerSpectator {
  id: string;
  name: string;
  socketId: string;
}

export interface ServerRoom {
  roomCode: string;
  status: 'LOBBY' | 'IN_GAME' | 'ENDED';
  hostId: string;
  settings: RoomSettings;
  members: ServerMember[];
  spectators: ServerSpectator[];
  chatHistory: ChatMessage[];
  gameState: GameState | null;
  turnDeadlineMs: number | null;
  auctionDeadlineMs: number | null;
  turnTimer?: ReturnType<typeof setTimeout>;
  auctionTimer?: ReturnType<typeof setTimeout>;
  botTimer?: ReturnType<typeof setTimeout>;
  cleanupTimer?: ReturnType<typeof setTimeout>;
}

export interface RoomStore {
  get(roomCode: string): ServerRoom | undefined;
  set(roomCode: string, room: ServerRoom): void;
  delete(roomCode: string): boolean;
  values(): IterableIterator<ServerRoom>;
}

export class InMemoryRoomStore implements RoomStore {
  private readonly map = new Map<string, ServerRoom>();

  get(roomCode: string): ServerRoom | undefined {
    return this.map.get(roomCode.toUpperCase());
  }

  set(roomCode: string, room: ServerRoom): void {
    this.map.set(roomCode.toUpperCase(), room);
  }

  delete(roomCode: string): boolean {
    return this.map.delete(roomCode.toUpperCase());
  }

  values(): IterableIterator<ServerRoom> {
    return this.map.values();
  }
}
