import { z } from 'zod';
import { BOARD_TILE_COUNT } from '../constants.js';

export const TileTypeSchema = z.enum([
  'start',
  'city',
  'airport',
  'utility',
  'tax',
  'surprise',
  'lucky_bag',
  'timeout',
  'holiday',
  'go_to_timeout',
]);

export type TileType = z.infer<typeof TileTypeSchema>;

export const ColorGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  flag: z.string().min(1),
  color: z.string().min(1),
  houseCost: z.number().int().positive(),
});

export type ColorGroup = z.infer<typeof ColorGroupSchema>;

export const RentTableSchema = z.tuple([
  z.number().int().nonnegative(), // base
  z.number().int().nonnegative(), // 1 homestay
  z.number().int().nonnegative(), // 2 homestays
  z.number().int().nonnegative(), // 3 homestays
  z.number().int().nonnegative(), // 4 homestays
  z.number().int().nonnegative(), // 1 grand palace
]);

export type RentTable = z.infer<typeof RentTableSchema>;

export const TileSchema = z.object({
  index: z
    .number()
    .int()
    .min(0)
    .max(BOARD_TILE_COUNT - 1),
  type: TileTypeSchema,
  name: z.string().min(1),
  subtitle: z.string().optional(),
  icon: z.string().optional(),
  groupId: z.string().min(1).optional(),
  price: z.number().int().positive().optional(),
  rentTable: RentTableSchema.optional(),
  taxAmount: z.number().int().positive().optional(),
});

export type BoardTile = z.infer<typeof TileSchema>;

export const CardDeckKindSchema = z.enum(['surprise', 'lucky_bag']);
export type CardDeckKind = z.infer<typeof CardDeckKindSchema>;

export const CardEffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GAIN'), amount: z.number().int().positive() }),
  z.object({ type: z.literal('LOSE'), amount: z.number().int().positive() }),
  z.object({
    type: z.literal('MOVE_TO'),
    tileIndex: z
      .number()
      .int()
      .min(0)
      .max(BOARD_TILE_COUNT - 1),
    collectStart: z.boolean().default(true),
  }),
  z.object({ type: z.literal('MOVE_BACK'), steps: z.number().int().positive() }),
  z.object({ type: z.literal('GO_TO_TIMEOUT') }),
  z.object({ type: z.literal('JAIL_FREE') }),
  z.object({ type: z.literal('COLLECT_FROM_ALL'), amount: z.number().int().positive() }),
  z.object({ type: z.literal('PAY_ALL'), amount: z.number().int().positive() }),
  z.object({
    type: z.literal('REPAIRS'),
    perHomestay: z.number().int().nonnegative(),
    perPalace: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('NEAREST_AIRPORT'),
    rentMultiplier: z.number().int().positive().default(2),
  }),
  z.object({
    type: z.literal('NEAREST_UTILITY'),
    diceMultiplier: z.number().int().positive().default(10),
  }),
]);

export type CardEffect = z.infer<typeof CardEffectSchema>;

export const CardDefinitionSchema = z.object({
  id: z.string().min(1),
  deck: CardDeckKindSchema,
  title: z.string().min(1),
  description: z.string().min(1),
  effect: CardEffectSchema,
});

export type CardDefinition = z.infer<typeof CardDefinitionSchema>;

export const EditionThemeSchema = z.object({
  boardBg: z.string().default('#fef9c3'),
  centerBg: z.string().default('#fffbeb'),
  accentColor: z.string().default('#f59e0b'),
});

export const EditionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  currencySymbol: z.string().min(1).default('$'),
  theme: EditionThemeSchema.default({}),
  groups: z.array(ColorGroupSchema).min(1),
  tiles: z.array(TileSchema).length(BOARD_TILE_COUNT),
  surpriseCards: z.array(CardDefinitionSchema),
  luckyBagCards: z.array(CardDefinitionSchema),
});

export type Edition = z.infer<typeof EditionSchema>;
