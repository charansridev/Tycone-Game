import { z } from 'zod';
import { APP_NAME } from '../constants.js';

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.string(),
  version: z.string(),
  lanMode: z.boolean().optional(),
  lanIps: z.array(z.string()).optional(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const RoomSettingsSchema = z.object({
  maxPlayers: z.number().int().min(2).max(8).default(8),
  startingCash: z.number().int().min(200).max(10000).default(1500),
  startSalary: z.number().int().min(0).max(2000).default(200),
  doubleRentOnFullSet: z.boolean().default(true),
  auctionUnbought: z.boolean().default(true),
  evenBuild: z.boolean().default(true),
  vacationCash: z.boolean().default(false),
  noRentInTimeout: z.boolean().default(false),
  mortgageAllowed: z.boolean().default(true),
  tradingAllowed: z.boolean().default(true),
  randomizePlayerOrder: z.boolean().default(true),
  limitedBuildings: z.boolean().default(true),
  turnTimerSeconds: z.number().int().min(0).max(300).default(0),
  roundLimit: z.number().int().min(0).max(500).default(0),
  privateRoom: z.boolean().default(true),
  editionId: z.string().min(1).default('world-tour'),
  fillBots: z.boolean().default(false),
});

export type RoomSettings = z.infer<typeof RoomSettingsSchema>;

export const DEFAULT_ROOM_SETTINGS: RoomSettings = RoomSettingsSchema.parse({});

export const DEFAULT_SERVER_SERVICE_NAME = `${APP_NAME} Server`;
