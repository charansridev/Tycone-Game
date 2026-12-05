import { z } from 'zod';
import { BOARD_TILE_COUNT } from '../constants.js';

export const TradeBundleSchema = z.object({
  cash: z.number().int().nonnegative().default(0),
  propertyIndices: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(BOARD_TILE_COUNT - 1),
    )
    .default([]),
  getOutCards: z.number().int().nonnegative().default(0),
});

export type TradeBundle = z.infer<typeof TradeBundleSchema>;

export const GameActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ROLL_DICE'), playerId: z.string().min(1) }),
  z.object({ type: z.literal('BUY_PROPERTY'), playerId: z.string().min(1) }),
  z.object({ type: z.literal('DECLINE_PROPERTY'), playerId: z.string().min(1) }),
  z.object({
    type: z.literal('PLACE_BID'),
    playerId: z.string().min(1),
    amount: z.number().int().positive(),
  }),
  z.object({ type: z.literal('PASS_AUCTION'), playerId: z.string().min(1) }),
  z.object({
    type: z.literal('RESOLVE_AUCTION_TIMEOUT'),
    playerId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('BUILD_BUILDING'),
    playerId: z.string().min(1),
    tileIndex: z
      .number()
      .int()
      .min(0)
      .max(BOARD_TILE_COUNT - 1),
  }),
  z.object({
    type: z.literal('SELL_BUILDING'),
    playerId: z.string().min(1),
    tileIndex: z
      .number()
      .int()
      .min(0)
      .max(BOARD_TILE_COUNT - 1),
  }),
  z.object({
    type: z.literal('MORTGAGE_PROPERTY'),
    playerId: z.string().min(1),
    tileIndex: z
      .number()
      .int()
      .min(0)
      .max(BOARD_TILE_COUNT - 1),
  }),
  z.object({
    type: z.literal('UNMORTGAGE_PROPERTY'),
    playerId: z.string().min(1),
    tileIndex: z
      .number()
      .int()
      .min(0)
      .max(BOARD_TILE_COUNT - 1),
  }),
  z.object({ type: z.literal('PAY_TIMEOUT_FINE'), playerId: z.string().min(1) }),
  z.object({ type: z.literal('USE_TIMEOUT_CARD'), playerId: z.string().min(1) }),
  z.object({
    type: z.literal('PROPOSE_TRADE'),
    playerId: z.string().min(1),
    toPlayerId: z.string().min(1),
    offer: TradeBundleSchema,
    request: TradeBundleSchema,
  }),
  z.object({
    type: z.literal('RESPOND_TRADE'),
    playerId: z.string().min(1),
    tradeId: z.string().min(1),
    decision: z.enum(['ACCEPT', 'DECLINE', 'CANCEL']),
  }),
  z.object({ type: z.literal('DECLARE_BANKRUPTCY'), playerId: z.string().min(1) }),
  z.object({ type: z.literal('END_TURN'), playerId: z.string().min(1) }),
]);

export type GameAction = z.infer<typeof GameActionSchema>;
