import { io, type Socket } from 'socket.io-client';

export function getServerUrl(): string {
  return process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4000';
}

export function createGameSocket(): Socket {
  return io(getServerUrl(), {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
  });
}

export interface AckResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export function emitAck<T = unknown>(
  socket: Socket,
  event: string,
  payload?: unknown,
): Promise<AckResult<T>> {
  return new Promise((resolve) => {
    if (payload === undefined) {
      socket.emit(event, (res: AckResult<T>) => {
        resolve(res);
      });
    } else {
      socket.emit(event, payload, (res: AckResult<T>) => {
        resolve(res);
      });
    }
  });
}
