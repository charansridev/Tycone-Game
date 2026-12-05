import http from 'node:http';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { Server } from 'socket.io';
import { APP_NAME, type HealthResponse } from '@tycoon-yatra/shared';

dotenv.config();

export function createAppServer(
  clientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:3000',
): {
  app: express.Express;
  httpServer: http.Server;
  io: Server;
} {
  const app = express();
  const origins = clientOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: origins,
      credentials: true,
    }),
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    const payload: HealthResponse = {
      ok: true,
      service: `${APP_NAME} Server`,
      version: '0.1.0',
    };
    res.json(payload);
  });

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: origins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    socket.emit('server:welcome', { app: APP_NAME });
  });

  return { app, httpServer, io };
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 4000);
  const { httpServer } = createAppServer();
  httpServer.listen(port, () => {
    console.log(`${APP_NAME} server listening on http://localhost:${port}`);
  });
}
