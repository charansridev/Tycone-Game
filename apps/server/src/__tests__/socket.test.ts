import { io as ioc, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  ChatMessage,
  GameEvent,
  GameState,
  JoinRoomSuccess,
  RoomPublicState,
} from '@tycoon-yatra/shared';
import { createAppServer } from '../index.js';

interface AckResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

function emitWithAck<T>(socket: Socket, event: string, payload?: unknown): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, (res: AckResponse<T>) => {
        resolve(res);
      });
    } else {
      socket.emit(event, payload, (res: AckResponse<T>) => {
        resolve(res);
      });
    }
  });
}

function waitForEvent<T>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
): Promise<T> {
  return new Promise((resolve) => {
    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
}

describe('Socket.IO multiplayer room integration', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  async function startTestServer() {
    const srv = createAppServer({
      clientOrigin: '*',
      botDelayMs: 25,
      auctionTimerMs: 150,
      disconnectAutoPlayMs: 1000,
    });
    await new Promise<void>((resolve) => {
      srv.httpServer.listen(0, () => {
        resolve();
      });
    });
    const addr = srv.httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Expected numeric port');
    const url = `http://127.0.0.1:${addr.port}`;
    const sockets: Socket[] = [];

    cleanups.push(async () => {
      for (const s of sockets) {
        s.disconnect();
      }
      await srv.close();
    });

    const connect = async (): Promise<Socket> => {
      const s = ioc(url, { transports: ['websocket'] });
      sockets.push(s);
      await waitForEvent(s, 'server:welcome');
      return s;
    };

    return { srv, url, connect };
  }

  it('creates, joins, starts, plays turns, and reconnects with sessionToken', async () => {
    const { connect } = await startTestServer();
    const s1 = await connect();
    const s2 = await connect();

    const createRes = await emitWithAck<JoinRoomSuccess>(s1, 'room:create', {
      profile: { name: 'Asha', avatar: '🛺', color: '#ef4444' },
    });
    expect(createRes.ok).toBe(true);
    const roomCode = createRes.data?.roomCode ?? '';
    expect(roomCode).toHaveLength(5);

    const joinRes = await emitWithAck<JoinRoomSuccess>(s2, 'room:join', {
      roomCode,
      profile: { name: 'Vikram', avatar: '🐘', color: '#3b82f6' },
    });
    expect(joinRes.ok).toBe(true);
    const p2Id = joinRes.data?.playerId ?? '';
    const p2Token = joinRes.data?.sessionToken ?? '';

    // Host updates edition to India and disables randomization for predictable turn 1
    const updRes = await emitWithAck<RoomPublicState>(s1, 'room:update_settings', {
      settings: { editionId: 'india', randomizePlayerOrder: false, auctionUnbought: false },
    });
    expect(updRes.ok).toBe(true);
    expect(updRes.data?.settings.editionId).toBe('india');

    await emitWithAck(s2, 'room:ready', { ready: true });

    const gameStartedPromise = waitForEvent<{ state: GameState; events: GameEvent[] }>(
      s1,
      'game:state',
    );
    const startRes = await emitWithAck(s1, 'room:start', {});
    expect(startRes.ok).toBe(true);

    const started = await gameStartedPromise;
    expect(started.state.edition.id).toBe('india');
    const p1Id = createRes.data?.playerId ?? '';
    expect(started.state.turnOrder[0]).toBe(p1Id);

    // Reject spoofed playerId
    const spoofRes = await emitWithAck(s2, 'game:action', {
      type: 'ROLL_DICE',
      playerId: p1Id,
    });
    expect(spoofRes.ok).toBe(false);

    // p1 rolls dice
    const afterRollPromise = waitForEvent<{ state: GameState; events: GameEvent[] }>(
      s2,
      'game:state',
      (d) => d.events.some((e) => e.type === 'DICE_ROLLED'),
    );
    const rollRes = await emitWithAck(s1, 'game:action', {
      type: 'ROLL_DICE',
      playerId: p1Id,
    });
    expect(rollRes.ok).toBe(true);
    const afterRoll = await afterRollPromise;
    expect(afterRoll.state.lastDice).not.toBeNull();

    // Disconnect s2 and reconnect with p2Token
    s2.disconnect();
    await new Promise((r) => setTimeout(r, 40));

    const s2Re = await connect();
    const reStatePromise = waitForEvent<{ state: GameState; events: GameEvent[] }>(
      s2Re,
      'game:state',
    );
    const reJoinRes = await emitWithAck<JoinRoomSuccess>(s2Re, 'room:join', {
      roomCode,
      profile: { name: 'Vikram', avatar: '🐘', color: '#3b82f6' },
      sessionToken: p2Token,
    });
    expect(reJoinRes.ok).toBe(true);
    expect(reJoinRes.data?.playerId).toBe(p2Id);
    expect(reJoinRes.data?.isSpectator).toBe(false);
    const restored = await reStatePromise;
    expect(restored.state.gameId).toBe(started.state.gameId);
  });

  it('runs bots automatically, handles spectators, and filters chat', async () => {
    const { connect } = await startTestServer();
    const host = await connect();

    const created = await emitWithAck<JoinRoomSuccess>(host, 'room:create', {
      profile: { name: 'Host', avatar: '🐯', color: '#10b981' },
      settings: { randomizePlayerOrder: false },
    });
    const roomCode = created.data?.roomCode ?? '';

    await emitWithAck(host, 'room:add_bot', { difficulty: 'medium' });

    // Start game: host is turnOrder[0], bot is turnOrder[1]
    await emitWithAck(host, 'room:start', {});

    // Spectator joins active game
    const spec = await connect();
    const specJoin = await emitWithAck<JoinRoomSuccess>(spec, 'room:join', {
      roomCode,
      profile: { name: 'Watcher', avatar: '🐧', color: '#8b5cf6' },
    });
    expect(specJoin.ok).toBe(true);
    expect(specJoin.data?.isSpectator).toBe(true);

    // Spectator cannot act
    const specAct = await emitWithAck(spec, 'game:action', {
      type: 'ROLL_DICE',
      playerId: specJoin.data?.playerId ?? '',
    });
    expect(specAct.ok).toBe(false);

    // Chat profanity filter check
    const chatPromise = waitForEvent<ChatMessage>(host, 'chat:message', (m) => !m.system);
    await emitWithAck(spec, 'chat:send', { text: 'holy shit nice roll!' });
    const msg = await chatPromise;
    expect(msg.text).toBe('holy *** nice roll!');
  });
});
