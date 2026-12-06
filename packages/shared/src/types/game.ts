import type { GameAction, TradeBundle } from '../schemas/actions.js';
import type { Edition } from '../schemas/edition.js';
import type { RoomSettings } from '../schemas/settings.js';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export type GamePhase =
  | 'AWAIT_ROLL'
  | 'AWAIT_BUY_DECISION'
  | 'AUCTION'
  | 'AWAIT_DEBT_RESOLUTION'
  | 'AWAIT_END_TURN'
  | 'GAME_OVER';

export interface PlayerStats {
  rentCollected: number;
  rentPaid: number;
  taxesPaid: number;
  propertiesBought: number;
  turnsTaken: number;
  doublesRolled: number;
  timeoutVisits: number;
  netWorthHistory: number[];
}

export interface PlayerState {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  cash: number;
  position: number;
  inTimeout: boolean;
  timeoutAttempts: number;
  getOutCards: number;
  bankrupt: boolean;
  disconnected: boolean;
  stats: PlayerStats;
}

export interface PropertyOwnership {
  ownerId: string;
  houses: number; // 0..4 Homestays
  hasPalace: boolean; // 1 Grand Palace
  mortgaged: boolean;
}

export interface ActiveAuction {
  tileIndex: number;
  currentBid: number;
  highestBidderId: string | null;
  eligiblePlayerIds: string[];
  passedPlayerIds: string[];
  /** Remaining property indices to auction after this one (e.g. bank bankruptcy liquidation) */
  queueTileIndices: number[];
  /** Phase to return to once the auction (and any queued auctions) finishes */
  returnPhase: 'AWAIT_ROLL' | 'AWAIT_END_TURN';
  /** When true, ending the auction advances to the next player's turn (bank bankruptcy) */
  advanceTurnOnFinish?: boolean;
}

export type ResumeAfterDebt =
  | { type: 'NONE' }
  | { type: 'MOVE_AFTER_TIMEOUT'; steps: number }
  | { type: 'CONTINUE_TURN' }
  | { type: 'START_TURN' };

export interface QueuedDebtItem {
  debtorId: string;
  creditorId: string | null;
  amount: number;
  reason: string;
  depositToHolidayPot?: boolean;
}

export interface PendingDebt {
  debtorId: string;
  creditorId: string | null; // null means owed to bank
  amount: number;
  reason: string;
  depositToHolidayPot?: boolean;
  /** For PAY_ALL when split across multiple active opponents */
  splitCreditorIds?: string[];
  /** Remaining debts to collect (e.g. COLLECT_FROM_ALL) */
  followUpQueue?: QueuedDebtItem[];
  resumeAfterDebt: ResumeAfterDebt;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offer: TradeBundle;
  request: TradeBundle;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
}

export interface BankState {
  homestays: number;
  palaces: number;
  holidayPot: number;
}

export interface DeckState {
  surpriseOrder: string[];
  surpriseCursor: number;
  luckyBagOrder: string[];
  luckyBagCursor: number;
}

export interface GameState {
  gameId: string;
  seed: number;
  rngState: number;
  settings: RoomSettings;
  edition: Edition;
  players: Record<string, PlayerState>;
  turnOrder: string[];
  turnIndex: number;
  roundNumber: number;
  turnCount: number;
  phase: GamePhase;
  lastDice: [number, number] | null;
  consecutiveDoubles: number;
  canRollAgain: boolean;
  pendingBuyTileIndex: number | null;
  activeAuction: ActiveAuction | null;
  pendingDebt: PendingDebt | null;
  pendingTrades: Record<string, TradeOffer>;
  nextTradeSeq: number;
  ownership: Record<number, PropertyOwnership>;
  bank: BankState;
  decks: DeckState;
  tileLandCounts: Record<number, number>;
  winnerId: string | null;
  winReason: 'LAST_PLAYER_STANDING' | 'ROUND_LIMIT' | null;
}

export type GameEvent =
  | { type: 'GAME_STARTED'; turnOrder: string[] }
  | { type: 'TURN_STARTED'; playerId: string; roundNumber: number }
  | { type: 'DICE_ROLLED'; playerId: string; dice: [number, number]; isDoubles: boolean }
  | { type: 'PASSED_START'; playerId: string; amount: number }
  | { type: 'LANDED_ON_START'; playerId: string; amount: number }
  | { type: 'PLAYER_MOVED'; playerId: string; from: number; to: number; steps: number }
  | { type: 'PROPERTY_BOUGHT'; playerId: string; tileIndex: number; price: number }
  | { type: 'PROPERTY_DECLINED'; playerId: string; tileIndex: number }
  | {
      type: 'RENT_PAID';
      fromPlayerId: string;
      toPlayerId: string;
      tileIndex: number;
      amount: number;
    }
  | { type: 'TAX_PAID'; playerId: string; tileIndex: number; amount: number }
  | { type: 'HOLIDAY_POT_COLLECTED'; playerId: string; amount: number }
  | {
      type: 'SENT_TO_TIMEOUT';
      playerId: string;
      reason: 'THREE_DOUBLES' | 'LANDED_ON_GO_TO_TIMEOUT' | 'CARD';
    }
  | {
      type: 'EXITED_TIMEOUT';
      playerId: string;
      reason: 'DOUBLES' | 'PAID_FINE' | 'USED_CARD' | 'THIRD_ATTEMPT_FINE';
    }
  | { type: 'STAYED_IN_TIMEOUT'; playerId: string; attempt: number }
  | {
      type: 'CARD_SPACE_LANDED';
      playerId: string;
      deck: 'surprise' | 'lucky_bag';
      tileIndex: number;
    }
  | {
      type: 'CARD_DRAWN';
      playerId: string;
      deck: 'surprise' | 'lucky_bag';
      cardId: string;
      title: string;
      description: string;
    }
  | { type: 'AUCTION_STARTED'; tileIndex: number }
  | { type: 'AUCTION_BID'; playerId: string; tileIndex: number; amount: number }
  | { type: 'AUCTION_PASSED'; playerId: string; tileIndex: number }
  | { type: 'AUCTION_ENDED'; tileIndex: number; winnerId: string | null; price: number }
  | {
      type: 'BUILDING_CHANGED';
      playerId: string;
      tileIndex: number;
      houses: number;
      hasPalace: boolean;
      deltaCost: number;
    }
  | {
      type: 'MORTGAGE_CHANGED';
      playerId: string;
      tileIndex: number;
      mortgaged: boolean;
      amount: number;
    }
  | { type: 'TRADE_PROPOSED'; tradeId: string; fromPlayerId: string; toPlayerId: string }
  | {
      type: 'TRADE_RESOLVED';
      tradeId: string;
      status: 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
    }
  | { type: 'DEBT_INCURRED'; debtorId: string; creditorId: string | null; amount: number }
  | { type: 'DEBT_SETTLED'; debtorId: string; creditorId: string | null; amount: number }
  | { type: 'PLAYER_BANKRUPT'; playerId: string; creditorId: string | null }
  | { type: 'TURN_ENDED'; playerId: string }
  | {
      type: 'GAME_ENDED';
      winnerId: string;
      reason: 'LAST_PLAYER_STANDING' | 'ROUND_LIMIT';
    };

export interface ReduceContext {
  /** Test-only override for deterministic roll tests; never populated from client payloads */
  forcedDice?: [number, number];
}

export interface ReduceResult {
  state: GameState;
  events: GameEvent[];
}

export class EngineError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}

export type ReducerFn = (state: GameState, action: GameAction, ctx?: ReduceContext) => ReduceResult;
