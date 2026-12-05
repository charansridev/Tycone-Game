import http from 'node:http';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import {
  APP_NAME,
  ChatReactPayloadSchema,
  ChatSendPayloadSchema,
  ClientGameActionPayloadSchema,
  RoomAddBotPayloadSchema,
  RoomCreatePayloadSchema,
  RoomJoinPayloadSchema,
  RoomKickPayloadSchema,
  RoomQuickPlayPayloadSchema,
  RoomReadyPayloadSchema,
  RoomRemoveBotPayloadSchema,
  RoomStartPayloadSchema,
  RoomUpdateSettingsPayloadSchema,
  type HealthResponse,
} from '@tycoon-yatra/shared';
import { RoomManager, type RoomManagerOptions } from './rooms/RoomManager.js';
import { createCorsOriginDelegate, isLanModeEnabled, parseAllowedOrigins } from './utils/cors.js';
import { detectServerLanIps } from './utils/network.js';
import { SocketRateLimiter } from './utils/rateLimit.js';

dotenv.config();

type AckFn =
  ((res: { ok: true; data?: unknown } | { ok: false; error: string }) => void) | undefined;

function replyAck(
  ack: AckFn,
  payload: { ok: true; data?: unknown } | { ok: false; error: string },
): void {
  if (typeof ack === 'function') {
    ack(payload);
  }
}

export interface AppServerOptions extends RoomManagerOptions {
  clientOrigin?: string;
  lanMode?: boolean;
}

export function createAppServer(optionsOrOrigin: AppServerOptions | string = {}): {
  app: express.Express;
  httpServer: http.Server;
  io: Server;
  roomManager: RoomManager;
  lanMode: boolean;
  close: () => Promise<void>;
} {
  const opts: AppServerOptions =
    typeof optionsOrOrigin === 'string' ? { clientOrigin: optionsOrOrigin } : optionsOrOrigin;

  const clientOrigin = opts.clientOrigin ?? process.env.CLIENT_ORIGIN ?? 'http://localhost:3000';
  const lanMode = opts.lanMode ?? isLanModeEnabled(process.env.LAN_MODE);
  const app = express();
  const origins = parseAllowedOrigins(clientOrigin);
  const corsOrigin = createCorsOriginDelegate({ lanMode, allowedOrigins: origins });

  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', (_req, res) => {
    const payload: HealthResponse = {
      ok: true,
      service: `${APP_NAME} Server`,
      version: '0.1.0',
      ...(lanMode ? { lanMode: true, lanIps: detectServerLanIps() } : {}),
    };
    res.json(payload);
  });

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    maxHttpBufferSize: 16_384,
  });

  const roomManager = new RoomManager(io, opts);
  const rateLimiter = new SocketRateLimiter();

  io.on('connection', (socket) => {
    socket.emit('server:welcome', { app: APP_NAME });

    const guard = (ack?: AckFn): boolean => {
      if (!rateLimiter.allow(socket.id)) {
        const message = 'Slow down! Too many requests.';
        socket.emit('game:error', { message });
        replyAck(ack, { ok: false, error: message });
        return false;
      }
      return true;
    };

    const handleError = (err: unknown, ack?: AckFn): void => {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      socket.emit('game:error', { message });
      replyAck(ack, { ok: false, error: message });
    };

    socket.on('room:create', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomCreatePayloadSchema.parse(rawPayload);
        const data = roomManager.createRoom(socket.id, parsed.profile, parsed.settings);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:join', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomJoinPayloadSchema.parse(rawPayload);
        const data = roomManager.joinRoom(
          socket.id,
          parsed.roomCode,
          parsed.profile,
          parsed.sessionToken,
        );
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:quick_play', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomQuickPlayPayloadSchema.parse(rawPayload);
        const data = roomManager.quickPlay(socket.id, parsed.profile);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:leave', (ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        roomManager.leaveCurrentRoom(socket.id);
        replyAck(ack, { ok: true });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:ready', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomReadyPayloadSchema.parse(rawPayload);
        const data = roomManager.setReady(socket.id, parsed.ready);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:update_settings', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomUpdateSettingsPayloadSchema.parse(rawPayload);
        const data = roomManager.updateSettings(socket.id, parsed.settings);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:kick', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomKickPayloadSchema.parse(rawPayload);
        const data = roomManager.kickPlayer(socket.id, parsed.targetPlayerId);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:add_bot', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomAddBotPayloadSchema.parse(rawPayload);
        const data = roomManager.addBot(socket.id, parsed.difficulty);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:remove_bot', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomRemoveBotPayloadSchema.parse(rawPayload);
        const data = roomManager.removeBot(socket.id, parsed.botId);
        replyAck(ack, { ok: true, data });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:start', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = RoomStartPayloadSchema.parse(rawPayload ?? {});
        roomManager.startGame(socket.id, parsed.force ?? false);
        replyAck(ack, { ok: true });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('room:rematch', (ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        roomManager.rematch(socket.id);
        replyAck(ack, { ok: true });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('game:action', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = ClientGameActionPayloadSchema.parse(rawPayload);
        roomManager.handleGameAction(socket.id, parsed);
        replyAck(ack, { ok: true });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('chat:send', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = ChatSendPayloadSchema.parse(rawPayload);
        roomManager.sendChat(socket.id, parsed.text);
        replyAck(ack, { ok: true });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('chat:react', (rawPayload: unknown, ack?: AckFn) => {
      if (!guard(ack)) return;
      try {
        const parsed = ChatReactPayloadSchema.parse(rawPayload);
        roomManager.sendReaction(socket.id, parsed.emoji);
        replyAck(ack, { ok: true });
      } catch (err) {
        handleError(err, ack);
      }
    });

    socket.on('disconnect', () => {
      rateLimiter.remove(socket.id);
      roomManager.handleDisconnect(socket.id);
    });
  });

  const close = async (): Promise<void> => {
    roomManager.destroy();
    await new Promise<void>((resolve) => {
      void io.close(() => {
        resolve();
      });
    });
    if (httpServer.listening) {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    }
  };

  return { app, httpServer, io, roomManager, lanMode, close };
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 4000);
  const host = process.env.HOST ?? '0.0.0.0';
  const { httpServer, lanMode } = createAppServer();
  httpServer.listen(port, host, () => {
    console.log(
      `${APP_NAME} server listening on http://${host}:${port} (LAN_MODE=${lanMode ? 'true' : 'false'})`,
    );
  });
}
