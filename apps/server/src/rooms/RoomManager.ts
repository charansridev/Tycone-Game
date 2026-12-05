import crypto from 'node:crypto';
import {
  BUILTIN_EDITION_MAP,
  DEFAULT_ROOM_SETTINGS,
  MIX_IT_UP_EDITION_ID,
  PLAYER_COLORS,
  RoomSettingsSchema,
  TOKEN_AVATARS,
  chooseBotAction,
  createInitialGameState,
  getCurrentPlayerId,
  reduce,
  type BotDifficulty,
  type ChatMessage,
  type EmojiReaction,
  type GameAction,
  type GameEvent,
  type JoinRoomSuccess,
  type PlayerProfile,
  type RoomPublicState,
  type RoomSettings,
} from '@tycoon-yatra/shared';
import type { Server } from 'socket.io';
import {
  InMemoryRoomStore,
  type RoomStore,
  type ServerMember,
  type ServerRoom,
} from '../store/RoomStore.js';
import {
  generateId,
  generateRoomCode,
  generateToken,
  sanitizeChatText,
  sanitizeName,
} from '../utils/sanitize.js';

export interface RoomManagerOptions {
  store?: RoomStore;
  botDelayMs?: number;
  auctionTimerMs?: number;
  reconnectGraceMs?: number;
  disconnectAutoPlayMs?: number;
  emptyRoomTtlMs?: number;
}

const BOT_NAMES = [
  'ChaiBot',
  'RickshawAI',
  'NomadBot',
  'AtlasAI',
  'PassportBot',
  'JetBot',
  'YatraAI',
];

export class RoomManager {
  private readonly store: RoomStore;
  private readonly socketToSession = new Map<
    string,
    { roomCode: string; playerId: string; isSpectator: boolean }
  >();
  private readonly botDelayMs: number;
  private readonly auctionTimerMs: number;
  private readonly reconnectGraceMs: number;
  private readonly disconnectAutoPlayMs: number;
  private readonly emptyRoomTtlMs: number;

  constructor(
    private readonly io: Server,
    options: RoomManagerOptions = {},
  ) {
    this.store = options.store ?? new InMemoryRoomStore();
    this.botDelayMs = options.botDelayMs ?? 450;
    this.auctionTimerMs = options.auctionTimerMs ?? 10_000;
    this.reconnectGraceMs = options.reconnectGraceMs ?? 120_000;
    this.disconnectAutoPlayMs = options.disconnectAutoPlayMs ?? 4_000;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? 300_000;
  }

  getRoomCount(): number {
    let count = 0;
    for (const _ of this.store.values()) {
      count += 1;
    }
    return count;
  }

  getSession(
    socketId: string,
  ): { roomCode: string; playerId: string; isSpectator: boolean } | undefined {
    return this.socketToSession.get(socketId);
  }

  toPublicState(room: ServerRoom): RoomPublicState {
    return {
      roomCode: room.roomCode,
      status: room.status,
      hostId: room.hostId,
      settings: room.settings,
      members: room.members.map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        color: m.color,
        ready: m.ready,
        isHost: m.isHost,
        isBot: m.isBot,
        botDifficulty: m.botDifficulty,
        connected: m.connected,
      })),
      spectators: room.spectators.map((s) => ({ id: s.id, name: s.name })),
      chatHistory: room.chatHistory.slice(-50),
      turnDeadlineMs: room.turnDeadlineMs,
      auctionDeadlineMs: room.auctionDeadlineMs,
    };
  }

  private emitRoomState(room: ServerRoom): void {
    this.io.to(room.roomCode).emit('room:state', this.toPublicState(room));
  }

  private emitGameState(room: ServerRoom, events: GameEvent[]): void {
    if (!room.gameState) return;
    this.io.to(room.roomCode).emit('game:state', {
      state: room.gameState,
      events,
    });
  }

  private addSystemMessage(room: ServerRoom, text: string): void {
    const msg: ChatMessage = {
      id: generateId('msg'),
      senderId: 'system',
      senderName: 'System',
      text,
      timestamp: Date.now(),
      system: true,
    };
    room.chatHistory.push(msg);
    if (room.chatHistory.length > 100) {
      room.chatHistory.shift();
    }
    this.io.to(room.roomCode).emit('chat:message', msg);
  }

  private clearRoomTimers(room: ServerRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    if (room.auctionTimer) {
      clearTimeout(room.auctionTimer);
      room.auctionTimer = undefined;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = undefined;
    }
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = undefined;
    }
    for (const m of room.members) {
      if (m.disconnectTimer) {
        clearTimeout(m.disconnectTimer);
        m.disconnectTimer = undefined;
      }
      if (m.autoPlayTimer) {
        clearTimeout(m.autoPlayTimer);
        m.autoPlayTimer = undefined;
      }
    }
  }

  destroy(): void {
    for (const room of this.store.values()) {
      this.clearRoomTimers(room);
    }
  }

  private joinSocketToRoom(socketId: string, roomCode: string): void {
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) {
      void socket.join(roomCode);
    }
  }

  private leaveSocketFromRoom(socketId: string, roomCode: string): void {
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) {
      void socket.leave(roomCode);
    }
  }

  createRoom(
    socketId: string,
    profile: PlayerProfile,
    partialSettings?: Partial<RoomSettings>,
  ): JoinRoomSuccess {
    this.leaveCurrentRoom(socketId);

    const roomCode = generateRoomCode((c) => this.store.get(c) !== undefined);
    const settings = RoomSettingsSchema.parse({
      ...DEFAULT_ROOM_SETTINGS,
      ...partialSettings,
    });
    if (!BUILTIN_EDITION_MAP[settings.editionId] && settings.editionId !== MIX_IT_UP_EDITION_ID) {
      settings.editionId = 'world-tour';
    }

    const hostId = generateId('p');
    const sessionToken = generateToken();
    const hostMember: ServerMember = {
      id: hostId,
      name: sanitizeName(profile.name),
      avatar: profile.avatar,
      color: profile.color,
      ready: true,
      isHost: true,
      isBot: false,
      sessionToken,
      socketId,
      connected: true,
    };

    const room: ServerRoom = {
      roomCode,
      status: 'LOBBY',
      hostId,
      settings,
      members: [hostMember],
      spectators: [],
      chatHistory: [],
      gameState: null,
      turnDeadlineMs: null,
      auctionDeadlineMs: null,
    };

    this.store.set(roomCode, room);
    this.socketToSession.set(socketId, { roomCode, playerId: hostId, isSpectator: false });
    this.joinSocketToRoom(socketId, roomCode);
    this.emitRoomState(room);

    return {
      roomCode,
      playerId: hostId,
      sessionToken,
      isSpectator: false,
      roomState: this.toPublicState(room),
    };
  }

  joinRoom(
    socketId: string,
    rawRoomCode: string,
    profile: PlayerProfile,
    sessionToken?: string,
  ): JoinRoomSuccess {
    const roomCode = rawRoomCode.trim().toUpperCase();
    const room = this.store.get(roomCode);
    if (!room) {
      throw new Error(`Room ${roomCode} was not found.`);
    }

    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = undefined;
    }

    // Attempt reconnection via sessionToken
    if (sessionToken) {
      const existing = room.members.find((m) => !m.isBot && m.sessionToken === sessionToken);
      if (existing) {
        this.leaveCurrentRoom(socketId);
        if (existing.disconnectTimer) {
          clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = undefined;
        }
        if (existing.autoPlayTimer) {
          clearTimeout(existing.autoPlayTimer);
          existing.autoPlayTimer = undefined;
        }
        existing.socketId = socketId;
        existing.connected = true;

        if (room.gameState?.players[existing.id]) {
          const p = room.gameState.players[existing.id];
          if (p) p.disconnected = false;
        }

        this.socketToSession.set(socketId, {
          roomCode,
          playerId: existing.id,
          isSpectator: false,
        });
        this.joinSocketToRoom(socketId, roomCode);
        this.addSystemMessage(room, `${existing.name} reconnected.`);
        this.emitRoomState(room);
        this.emitGameState(room, []);

        return {
          roomCode,
          playerId: existing.id,
          sessionToken: existing.sessionToken,
          isSpectator: false,
          roomState: this.toPublicState(room),
        };
      }
    }

    this.leaveCurrentRoom(socketId);

    // If game already started, join as spectator
    if (room.status !== 'LOBBY') {
      const specId = generateId('spec');
      const specName = sanitizeName(profile.name);
      room.spectators.push({ id: specId, name: specName, socketId });
      this.socketToSession.set(socketId, {
        roomCode,
        playerId: specId,
        isSpectator: true,
      });
      this.joinSocketToRoom(socketId, roomCode);
      this.emitRoomState(room);
      this.emitGameState(room, []);

      return {
        roomCode,
        playerId: specId,
        sessionToken: generateToken(),
        isSpectator: true,
        roomState: this.toPublicState(room),
      };
    }

    if (room.members.length >= room.settings.maxPlayers) {
      throw new Error(`Room ${roomCode} is full (${room.settings.maxPlayers} players max).`);
    }

    const playerId = generateId('p');
    const newToken = generateToken();
    const member: ServerMember = {
      id: playerId,
      name: sanitizeName(profile.name),
      avatar: profile.avatar,
      color: profile.color,
      ready: false,
      isHost: false,
      isBot: false,
      sessionToken: newToken,
      socketId,
      connected: true,
    };
    room.members.push(member);
    this.socketToSession.set(socketId, { roomCode, playerId, isSpectator: false });
    this.joinSocketToRoom(socketId, roomCode);
    this.addSystemMessage(room, `${member.name} joined the lobby.`);
    this.emitRoomState(room);

    return {
      roomCode,
      playerId,
      sessionToken: newToken,
      isSpectator: false,
      roomState: this.toPublicState(room),
    };
  }

  quickPlay(socketId: string, profile: PlayerProfile): JoinRoomSuccess {
    for (const room of this.store.values()) {
      if (
        room.status === 'LOBBY' &&
        !room.settings.privateRoom &&
        room.members.length < room.settings.maxPlayers
      ) {
        return this.joinRoom(socketId, room.roomCode, profile);
      }
    }
    return this.createRoom(socketId, profile, { privateRoom: false });
  }

  setReady(socketId: string, ready: boolean): RoomPublicState {
    const { room, member } = this.requireMember(socketId);
    if (room.status !== 'LOBBY') {
      throw new Error('Cannot change ready state after game has started.');
    }
    member.ready = ready;
    this.emitRoomState(room);
    return this.toPublicState(room);
  }

  updateSettings(socketId: string, partial: Partial<RoomSettings>): RoomPublicState {
    const { room, member } = this.requireMember(socketId);
    if (!member.isHost) {
      throw new Error('Only the host can change room settings.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Settings are locked once the game starts.');
    }

    const next = RoomSettingsSchema.parse({ ...room.settings, ...partial });
    if (next.maxPlayers < room.members.length) {
      throw new Error(`Cannot lower max players below current count (${room.members.length}).`);
    }
    if (!BUILTIN_EDITION_MAP[next.editionId] && next.editionId !== MIX_IT_UP_EDITION_ID) {
      throw new Error(`Unknown edition "${next.editionId}".`);
    }
    room.settings = next;
    this.emitRoomState(room);
    return this.toPublicState(room);
  }

  kickPlayer(socketId: string, targetPlayerId: string): RoomPublicState {
    const { room, member } = this.requireMember(socketId);
    if (!member.isHost) {
      throw new Error('Only the host can kick players.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Cannot kick players after the game starts.');
    }
    if (targetPlayerId === member.id) {
      throw new Error('Host cannot kick themselves.');
    }

    const idx = room.members.findIndex((m) => m.id === targetPlayerId);
    if (idx === -1) {
      throw new Error('Player not found in lobby.');
    }
    const [removed] = room.members.splice(idx, 1);
    if (removed?.socketId) {
      this.io.to(removed.socketId).emit('room:kicked', { roomCode: room.roomCode });
      this.leaveSocketFromRoom(removed.socketId, room.roomCode);
      this.socketToSession.delete(removed.socketId);
    }
    if (removed) {
      this.addSystemMessage(room, `${removed.name} was removed from the lobby.`);
    }
    this.emitRoomState(room);
    return this.toPublicState(room);
  }

  addBot(socketId: string, difficulty: BotDifficulty): RoomPublicState {
    const { room, member } = this.requireMember(socketId);
    if (!member.isHost) {
      throw new Error('Only the host can add bots.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Cannot add bots after the game starts.');
    }
    if (room.members.length >= room.settings.maxPlayers) {
      throw new Error('Room is already full.');
    }
    this.appendBotMember(room, difficulty);
    this.emitRoomState(room);
    return this.toPublicState(room);
  }

  removeBot(socketId: string, botId: string): RoomPublicState {
    const { room, member } = this.requireMember(socketId);
    if (!member.isHost) {
      throw new Error('Only the host can remove bots.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Cannot remove bots after the game starts.');
    }
    const idx = room.members.findIndex((m) => m.id === botId && m.isBot);
    if (idx === -1) {
      throw new Error('Bot not found.');
    }
    room.members.splice(idx, 1);
    this.emitRoomState(room);
    return this.toPublicState(room);
  }

  private appendBotMember(room: ServerRoom, difficulty: BotDifficulty): void {
    const botIndex = room.members.filter((m) => m.isBot).length;
    const baseName = BOT_NAMES[botIndex % BOT_NAMES.length] ?? 'Bot';
    const usedColors = new Set(room.members.map((m) => m.color));
    const color =
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.members.length % PLAYER_COLORS.length] ??
      '#3b82f6';
    const usedAvatars = new Set(room.members.map((m) => m.avatar));
    const avatar =
      TOKEN_AVATARS.find((a) => !usedAvatars.has(a)) ??
      TOKEN_AVATARS[room.members.length % TOKEN_AVATARS.length] ??
      '🐼';

    room.members.push({
      id: generateId('bot'),
      name: `${baseName} ${botIndex + 1}`,
      avatar,
      color,
      ready: true,
      isHost: false,
      isBot: true,
      botDifficulty: difficulty,
      sessionToken: generateToken(),
      socketId: null,
      connected: true,
    });
  }

  startGame(socketId: string, force = false): void {
    const { room, member } = this.requireMember(socketId);
    if (!member.isHost) {
      throw new Error('Only the host can start the game.');
    }
    if (room.status !== 'LOBBY') {
      throw new Error('Game has already started.');
    }

    if (room.settings.fillBots) {
      while (room.members.length < room.settings.maxPlayers) {
        this.appendBotMember(room, 'medium');
      }
    }

    if (room.members.length < 2) {
      throw new Error('At least 2 players (or bots) are required to start.');
    }

    if (!force) {
      const unready = room.members.filter((m) => !m.isHost && !m.isBot && !m.ready);
      if (unready.length > 0) {
        throw new Error('All players must be ready before starting.');
      }
    }

    const seed = crypto.randomInt(1, 2_147_483_647);
    const edition = BUILTIN_EDITION_MAP[room.settings.editionId];
    const gameState = createInitialGameState({
      gameId: generateId('game'),
      seed,
      players: room.members.map((m) => ({
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        color: m.color,
        isBot: m.isBot,
        botDifficulty: m.botDifficulty,
      })),
      settings: room.settings,
      edition,
    });

    room.status = 'IN_GAME';
    room.gameState = gameState;

    const events: GameEvent[] = [
      { type: 'GAME_STARTED', turnOrder: gameState.turnOrder },
      { type: 'TURN_STARTED', playerId: getCurrentPlayerId(gameState), roundNumber: 1 },
    ];

    this.addSystemMessage(room, 'Match started! Roll the dice!');
    this.emitRoomState(room);
    this.emitGameState(room, events);
    this.scheduleAutomationAndTimers(room);
  }

  rematch(socketId: string): void {
    const { room, member } = this.requireMember(socketId);
    if (!member.isHost) {
      throw new Error('Only the host can start a rematch.');
    }
    if (room.status !== 'ENDED') {
      throw new Error('Rematch is only available after the match ends.');
    }
    this.clearRoomTimers(room);
    room.status = 'LOBBY';
    room.gameState = null;
    room.turnDeadlineMs = null;
    room.auctionDeadlineMs = null;
    for (const m of room.members) {
      m.ready = m.isHost || m.isBot;
    }
    this.addSystemMessage(room, 'Returned to lobby for a rematch!');
    this.emitRoomState(room);
  }

  handleGameAction(socketId: string, action: GameAction): void {
    const session = this.socketToSession.get(socketId);
    if (!session) {
      throw new Error('You are not in a room.');
    }
    if (session.isSpectator) {
      throw new Error('Spectators cannot perform game actions.');
    }
    const room = this.store.get(session.roomCode);
    if (room?.status !== 'IN_GAME' || !room.gameState) {
      throw new Error('No active game in this room.');
    }

    // Never trust client playerId spoofing
    if (
      'playerId' in action &&
      action.playerId !== undefined &&
      action.playerId !== session.playerId
    ) {
      throw new Error('Player identity mismatch.');
    }

    this.applyAction(room, action);
  }

  private applyAction(room: ServerRoom, action: GameAction): void {
    if (!room.gameState) return;
    const prevAuctionBidder = room.gameState.activeAuction?.highestBidderId ?? null;
    const prevAuctionBid = room.gameState.activeAuction?.currentBid ?? 0;
    const prevTurnKey = `${room.gameState.turnCount}:${room.gameState.phase}:${room.gameState.consecutiveDoubles}`;

    const result = reduce(room.gameState, action);
    room.gameState = result.state;

    if (result.state.phase === 'GAME_OVER') {
      room.status = 'ENDED';
      room.turnDeadlineMs = null;
      room.auctionDeadlineMs = null;
      this.clearRoomTimers(room);
      this.emitGameState(room, result.events);
      this.emitRoomState(room);
      return;
    }

    const nextAuctionBidder = result.state.activeAuction?.highestBidderId ?? null;
    const nextAuctionBid = result.state.activeAuction?.currentBid ?? 0;
    const auctionChanged =
      result.state.phase === 'AUCTION' &&
      (prevAuctionBidder !== nextAuctionBidder || prevAuctionBid !== nextAuctionBid);
    const nextTurnKey = `${result.state.turnCount}:${result.state.phase}:${result.state.consecutiveDoubles}`;
    const turnStateChanged = prevTurnKey !== nextTurnKey;

    this.scheduleAutomationAndTimers(room, {
      resetAuctionTimer: auctionChanged,
      resetTurnTimer: turnStateChanged,
    });
    this.emitGameState(room, result.events);
    this.emitRoomState(room);
  }

  private scheduleAutomationAndTimers(
    room: ServerRoom,
    opts: { resetAuctionTimer?: boolean; resetTurnTimer?: boolean } = {
      resetAuctionTimer: true,
      resetTurnTimer: true,
    },
  ): void {
    const state = room.gameState;
    if (!state || state.phase === 'GAME_OVER') return;

    // 1. Auction timer (10s reset on every bid or new auction)
    if (state.phase === 'AUCTION') {
      if (opts.resetAuctionTimer || !room.auctionTimer) {
        if (room.auctionTimer) clearTimeout(room.auctionTimer);
        room.auctionDeadlineMs = Date.now() + this.auctionTimerMs;
        room.auctionTimer = setTimeout(() => {
          room.auctionTimer = undefined;
          room.auctionDeadlineMs = null;
          if (room.gameState?.phase === 'AUCTION') {
            try {
              this.applyAction(room, { type: 'RESOLVE_AUCTION_TIMEOUT' });
            } catch {
              // Ignore race if auction just closed
            }
          }
        }, this.auctionTimerMs);
      }
    } else {
      if (room.auctionTimer) {
        clearTimeout(room.auctionTimer);
        room.auctionTimer = undefined;
      }
      room.auctionDeadlineMs = null;
    }

    // 2. Turn timer (when configured > 0)
    if (state.phase !== 'AUCTION' && room.settings.turnTimerSeconds > 0) {
      if (opts.resetTurnTimer || !room.turnTimer) {
        if (room.turnTimer) clearTimeout(room.turnTimer);
        const ms = room.settings.turnTimerSeconds * 1000;
        room.turnDeadlineMs = Date.now() + ms;
        room.turnTimer = setTimeout(() => {
          room.turnTimer = undefined;
          room.turnDeadlineMs = null;
          this.autoPlayActivePlayer(room);
        }, ms);
      }
    } else if (state.phase === 'AUCTION' || room.settings.turnTimerSeconds === 0) {
      if (room.turnTimer) {
        clearTimeout(room.turnTimer);
        room.turnTimer = undefined;
      }
      room.turnDeadlineMs = null;
    }

    // 3. Schedule bot or disconnected human auto-play
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = undefined;
    }

    const automatedAction = this.findNextAutomatedAction(room);
    if (automatedAction) {
      const member = room.members.find((m) => m.id === automatedAction.actorId);
      const delay = member?.isBot ? this.botDelayMs : this.disconnectAutoPlayMs;
      room.botTimer = setTimeout(() => {
        room.botTimer = undefined;
        if (room.status === 'IN_GAME' && room.gameState) {
          try {
            this.applyAction(room, automatedAction.action);
          } catch {
            // Ignore stale action race
          }
        }
      }, delay);
    }
  }

  private isAutomatedMember(room: ServerRoom, playerId: string): boolean {
    const member = room.members.find((m) => m.id === playerId);
    if (!member) return false;
    return member.isBot || !member.connected;
  }

  private findNextAutomatedAction(
    room: ServerRoom,
  ): { actorId: string; action: GameAction } | null {
    const state = room.gameState;
    if (!state || state.phase === 'GAME_OVER') return null;

    // Pending trades aimed at bots or disconnected humans
    for (const trade of Object.values(state.pendingTrades)) {
      if (trade.status === 'PENDING' && this.isAutomatedMember(room, trade.toPlayerId)) {
        const action = chooseBotAction(state, trade.toPlayerId);
        if (action) return { actorId: trade.toPlayerId, action };
      }
    }

    if (state.phase === 'AWAIT_DEBT_RESOLUTION' && state.pendingDebt) {
      const debtorId = state.pendingDebt.debtorId;
      if (this.isAutomatedMember(room, debtorId)) {
        const action = chooseBotAction(state, debtorId);
        if (action) return { actorId: debtorId, action };
      }
      return null;
    }

    if (state.phase === 'AUCTION' && state.activeAuction) {
      for (const pid of state.activeAuction.eligiblePlayerIds) {
        if (!this.isAutomatedMember(room, pid)) continue;
        const action = chooseBotAction(state, pid);
        if (action) return { actorId: pid, action };
      }
      return null;
    }

    const curr = getCurrentPlayerId(state);
    if (this.isAutomatedMember(room, curr)) {
      const action = chooseBotAction(state, curr);
      if (action) return { actorId: curr, action };
    }

    return null;
  }

  private autoPlayActivePlayer(room: ServerRoom): void {
    const state = room.gameState;
    if (!state || state.phase === 'GAME_OVER') return;

    const targetId =
      state.phase === 'AWAIT_DEBT_RESOLUTION' && state.pendingDebt
        ? state.pendingDebt.debtorId
        : getCurrentPlayerId(state);

    const action = chooseBotAction(state, targetId, 'easy');
    if (action) {
      try {
        this.applyAction(room, action);
      } catch {
        // Ignore if state changed concurrently
      }
    }
  }

  sendChat(socketId: string, rawText: string): void {
    const session = this.socketToSession.get(socketId);
    if (!session) throw new Error('You are not in a room.');
    const room = this.store.get(session.roomCode);
    if (!room) throw new Error('Room not found.');

    const senderName = session.isSpectator
      ? (room.spectators.find((s) => s.id === session.playerId)?.name ?? 'Spectator')
      : (room.members.find((m) => m.id === session.playerId)?.name ?? 'Player');

    const text = sanitizeChatText(rawText);
    if (!text) return;

    const msg: ChatMessage = {
      id: generateId('msg'),
      senderId: session.playerId,
      senderName,
      text,
      timestamp: Date.now(),
    };
    room.chatHistory.push(msg);
    if (room.chatHistory.length > 100) {
      room.chatHistory.shift();
    }
    this.io.to(room.roomCode).emit('chat:message', msg);
  }

  sendReaction(socketId: string, emoji: string): void {
    const session = this.socketToSession.get(socketId);
    if (!session || session.isSpectator) return;
    const room = this.store.get(session.roomCode);
    if (!room) return;

    const reaction: EmojiReaction = {
      id: generateId('react'),
      playerId: session.playerId,
      emoji: emoji.slice(0, 8),
      timestamp: Date.now(),
    };
    this.io.to(room.roomCode).emit('chat:reaction', reaction);
  }

  leaveCurrentRoom(socketId: string): void {
    const session = this.socketToSession.get(socketId);
    if (!session) return;
    this.socketToSession.delete(socketId);

    const room = this.store.get(session.roomCode);
    if (!room) return;
    this.leaveSocketFromRoom(socketId, room.roomCode);

    if (session.isSpectator) {
      room.spectators = room.spectators.filter((s) => s.id !== session.playerId);
      this.emitRoomState(room);
      return;
    }

    if (room.status === 'LOBBY') {
      const idx = room.members.findIndex((m) => m.id === session.playerId);
      if (idx !== -1) {
        const [removed] = room.members.splice(idx, 1);
        if (removed?.isHost) {
          const nextHuman = room.members.find((m) => !m.isBot);
          if (nextHuman) {
            nextHuman.isHost = true;
            nextHuman.ready = true;
            room.hostId = nextHuman.id;
          }
        }
        if (removed) {
          this.addSystemMessage(room, `${removed.name} left the lobby.`);
        }
      }

      const anyHuman = room.members.some((m) => !m.isBot);
      if (!anyHuman) {
        this.clearRoomTimers(room);
        this.store.delete(room.roomCode);
        return;
      }
      this.emitRoomState(room);
      return;
    }

    // Leaving intentionally during IN_GAME/ENDED behaves like disconnect with grace expiry
    this.markMemberDisconnected(room, session.playerId);
  }

  handleDisconnect(socketId: string): void {
    const session = this.socketToSession.get(socketId);
    if (!session) return;
    this.socketToSession.delete(socketId);

    const room = this.store.get(session.roomCode);
    if (!room) return;

    if (session.isSpectator) {
      room.spectators = room.spectators.filter((s) => s.id !== session.playerId);
      this.emitRoomState(room);
      return;
    }

    if (room.status === 'LOBBY') {
      const member = room.members.find((m) => m.id === session.playerId);
      if (!member) return;
      member.socketId = null;
      member.connected = false;
      this.emitRoomState(room);

      if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
      member.disconnectTimer = setTimeout(() => {
        member.disconnectTimer = undefined;
        if (member.connected || room.status !== 'LOBBY') return;
        const idx = room.members.findIndex((m) => m.id === member.id);
        if (idx !== -1) {
          room.members.splice(idx, 1);
          if (member.isHost) {
            const nextHuman = room.members.find((m) => !m.isBot);
            if (nextHuman) {
              nextHuman.isHost = true;
              nextHuman.ready = true;
              room.hostId = nextHuman.id;
            }
          }
        }
        const anyHuman = room.members.some((m) => !m.isBot);
        if (!anyHuman) {
          this.clearRoomTimers(room);
          this.store.delete(room.roomCode);
          return;
        }
        this.emitRoomState(room);
      }, 30_000);
      return;
    }

    this.markMemberDisconnected(room, session.playerId);
  }

  private markMemberDisconnected(room: ServerRoom, playerId: string): void {
    const member = room.members.find((m) => m.id === playerId);
    if (!member) return;
    member.socketId = null;
    member.connected = false;

    const p = room.gameState?.players[playerId];
    if (p) {
      p.disconnected = true;
    }

    this.addSystemMessage(room, `${member.name} disconnected (seat held).`);
    this.emitRoomState(room);
    this.emitGameState(room, []);

    if (room.status === 'IN_GAME') {
      this.scheduleAutomationAndTimers(room, { resetAuctionTimer: false, resetTurnTimer: false });
    }

    // Hold seat for reconnectGraceMs
    if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
    member.disconnectTimer = setTimeout(() => {
      member.disconnectTimer = undefined;
      if (!member.connected) {
        this.addSystemMessage(room, `${member.name}'s reconnection window expired.`);
      }
    }, this.reconnectGraceMs);

    // If all humans are disconnected, schedule empty-room cleanup
    const anyConnectedHuman = room.members.some((m) => !m.isBot && m.connected);
    if (!anyConnectedHuman && room.spectators.length === 0) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      room.cleanupTimer = setTimeout(() => {
        this.clearRoomTimers(room);
        this.store.delete(room.roomCode);
      }, this.emptyRoomTtlMs);
    }
  }

  private requireMember(socketId: string): { room: ServerRoom; member: ServerMember } {
    const session = this.socketToSession.get(socketId);
    if (!session || session.isSpectator) {
      throw new Error('You must be an active player in a room.');
    }
    const room = this.store.get(session.roomCode);
    if (!room) {
      throw new Error('Room not found.');
    }
    const member = room.members.find((m) => m.id === session.playerId);
    if (!member) {
      throw new Error('Player record not found.');
    }
    return { room, member };
  }
}
