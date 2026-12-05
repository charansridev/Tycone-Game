import { deriveRentTable, getHouseCostForTier } from '../engine/rent.js';
import { shuffleWithSeed } from '../rng.js';
import type { BoardTile, ColorGroup, Edition } from '../schemas/edition.js';
import { CORE_WORLD_TOUR_EDITION } from './coreBoard.js';

interface CountryPoolEntry {
  id: string;
  name: string;
  flag: string;
  prestige: number;
  cities: Array<{ name: string; icon: string }>;
}

const GLOBAL_COUNTRY_POOL: CountryPoolEntry[] = [
  {
    id: 'nepal',
    name: 'Nepal',
    flag: '🇳🇵',
    prestige: 15,
    cities: [
      { name: 'Kathmandu', icon: '🛕' },
      { name: 'Pokhara', icon: '🏔️' },
      { name: 'Lumbini', icon: '🪷' },
    ],
  },
  {
    id: 'peru',
    name: 'Peru',
    flag: '🇵🇪',
    prestige: 20,
    cities: [
      { name: 'Cusco', icon: '🦙' },
      { name: 'Lima', icon: '🌊' },
      { name: 'Arequipa', icon: '⛰️' },
    ],
  },
  {
    id: 'vietnam',
    name: 'Vietnam',
    flag: '🇻🇳',
    prestige: 25,
    cities: [
      { name: 'Hanoi', icon: '🏮' },
      { name: 'Da Nang', icon: '🌉' },
      { name: 'Ho Chi Minh City', icon: '🛵' },
    ],
  },
  {
    id: 'kenya',
    name: 'Kenya',
    flag: '🇰🇪',
    prestige: 30,
    cities: [
      { name: 'Mombasa', icon: '🌴' },
      { name: 'Nakuru', icon: '🦒' },
      { name: 'Nairobi', icon: '🌆' },
    ],
  },
  {
    id: 'portugal',
    name: 'Portugal',
    flag: '🇵🇹',
    prestige: 35,
    cities: [
      { name: 'Porto', icon: '🌉' },
      { name: 'Lisbon', icon: '🚋' },
      { name: 'Faro', icon: '🏖️' },
    ],
  },
  {
    id: 'mexico',
    name: 'Mexico',
    flag: '🇲🇽',
    prestige: 40,
    cities: [
      { name: 'Oaxaca', icon: '🌮' },
      { name: 'Cancun', icon: '🏖️' },
      { name: 'Mexico City', icon: '🏛️' },
    ],
  },
  {
    id: 'brazil',
    name: 'Brazil',
    flag: '🇧🇷',
    prestige: 45,
    cities: [
      { name: 'Salvador', icon: '🥁' },
      { name: 'São Paulo', icon: '🏙️' },
      { name: 'Rio de Janeiro', icon: '🏖️' },
    ],
  },
  {
    id: 'egypt',
    name: 'Egypt',
    flag: '🇪🇬',
    prestige: 50,
    cities: [
      { name: 'Luxor', icon: '🏛️' },
      { name: 'Alexandria', icon: '⚓' },
      { name: 'Cairo', icon: '🐪' },
    ],
  },
  {
    id: 'india',
    name: 'India',
    flag: '🇮🇳',
    prestige: 55,
    cities: [
      { name: 'Goa', icon: '🌴' },
      { name: 'Jaipur', icon: '🕌' },
      { name: 'Mumbai', icon: '🎬' },
    ],
  },
  {
    id: 'turkiye',
    name: 'Türkiye',
    flag: '🇹🇷',
    prestige: 60,
    cities: [
      { name: 'Cappadocia', icon: '🎈' },
      { name: 'Ankara', icon: '🏰' },
      { name: 'Istanbul', icon: '🕌' },
    ],
  },
  {
    id: 'italy',
    name: 'Italy',
    flag: '🇮🇹',
    prestige: 65,
    cities: [
      { name: 'Venice', icon: '🛶' },
      { name: 'Milan', icon: '👗' },
      { name: 'Rome', icon: '🏛️' },
    ],
  },
  {
    id: 'spain',
    name: 'Spain',
    flag: '🇪🇸',
    prestige: 70,
    cities: [
      { name: 'Seville', icon: '💃' },
      { name: 'Barcelona', icon: '🎨' },
      { name: 'Madrid', icon: '👑' },
    ],
  },
  {
    id: 'france',
    name: 'France',
    flag: '🇫🇷',
    prestige: 78,
    cities: [
      { name: 'Nice', icon: '🏖️' },
      { name: 'Lyon', icon: '🥐' },
      { name: 'Paris', icon: '🗼' },
    ],
  },
  {
    id: 'japan',
    name: 'Japan',
    flag: '🇯🇵',
    prestige: 84,
    cities: [
      { name: 'Kyoto', icon: '⛩️' },
      { name: 'Osaka', icon: '🏯' },
      { name: 'Tokyo', icon: '🗼' },
    ],
  },
  {
    id: 'australia',
    name: 'Australia',
    flag: '🇦🇺',
    prestige: 90,
    cities: [
      { name: 'Brisbane', icon: '☀️' },
      { name: 'Melbourne', icon: '☕' },
      { name: 'Sydney', icon: '🦘' },
    ],
  },
  {
    id: 'uae',
    name: 'UAE',
    flag: '🇦🇪',
    prestige: 95,
    cities: [
      { name: 'Sharjah', icon: '🕌' },
      { name: 'Abu Dhabi', icon: '🏜️' },
      { name: 'Dubai', icon: '🌆' },
    ],
  },
];

const TIER_COLORS = [
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#f97316',
  '#ef4444',
  '#eab308',
  '#10b981',
  '#3b82f6',
] as const;

const TIER_CITY_SLOTS: ReadonlyArray<{ indices: number[]; prices: number[] }> = [
  { indices: [1, 3], prices: [60, 60] },
  { indices: [6, 8, 9], prices: [100, 100, 120] },
  { indices: [11, 13, 14], prices: [140, 140, 160] },
  { indices: [16, 18, 19], prices: [180, 180, 200] },
  { indices: [21, 23, 24], prices: [220, 220, 240] },
  { indices: [26, 27, 29], prices: [260, 260, 280] },
  { indices: [31, 32, 34], prices: [300, 300, 320] },
  { indices: [37, 39], prices: [350, 400] },
];

export const MIX_IT_UP_EDITION_ID = 'mix-it-up';

export function generateMixItUpEdition(seed: number): Edition {
  const { shuffled } = shuffleWithSeed(GLOBAL_COUNTRY_POOL, seed | 0 || 1);
  const picked = shuffled.slice(0, 8).sort((a, b) => a.prestige - b.prestige);

  const groups: ColorGroup[] = picked.map((country, tierIdx) => ({
    id: country.id,
    name: country.name,
    flag: country.flag,
    color: TIER_COLORS[tierIdx] ?? '#3b82f6',
    houseCost: getHouseCostForTier(tierIdx + 1),
  }));

  const tilesByIndex = new Map<number, BoardTile>();
  const fixedTiles: BoardTile[] = [
    { index: 0, type: 'start', name: 'Start', subtitle: 'Collect Boarding Pass bonus', icon: '🛫' },
    { index: 2, type: 'lucky_bag', name: 'Lucky Bag', icon: '🎒' },
    { index: 4, type: 'tax', name: 'Income Tax', taxAmount: 200, icon: '🧾' },
    { index: 5, type: 'airport', name: 'Sunrise Intl', price: 200, icon: '✈️' },
    { index: 7, type: 'surprise', name: 'Surprise', icon: '🎁' },
    { index: 10, type: 'timeout', name: 'Time-Out', subtitle: 'Just Visiting', icon: '⏳' },
    { index: 12, type: 'utility', name: 'Chai Stall', price: 150, icon: '🫖' },
    { index: 15, type: 'airport', name: 'Monsoon Intl', price: 200, icon: '✈️' },
    { index: 17, type: 'lucky_bag', name: 'Lucky Bag', icon: '🎒' },
    { index: 20, type: 'holiday', name: 'Holiday', subtitle: 'Relax & unwind', icon: '⛱️' },
    { index: 22, type: 'surprise', name: 'Surprise', icon: '🎁' },
    { index: 25, type: 'airport', name: 'Horizon Intl', price: 200, icon: '✈️' },
    { index: 28, type: 'utility', name: 'Wi-Fi Tower', price: 150, icon: '📡' },
    { index: 30, type: 'go_to_timeout', name: 'Go To Time-Out', icon: '🚨' },
    { index: 33, type: 'lucky_bag', name: 'Lucky Bag', icon: '🎒' },
    { index: 35, type: 'airport', name: 'Aurora Intl', price: 200, icon: '✈️' },
    { index: 36, type: 'surprise', name: 'Surprise', icon: '🎁' },
    { index: 38, type: 'tax', name: 'Luxury Tax', taxAmount: 100, icon: '💎' },
  ];

  for (const t of fixedTiles) {
    tilesByIndex.set(t.index, t);
  }

  picked.forEach((country, tierIdx) => {
    const slot = TIER_CITY_SLOTS[tierIdx];
    if (!slot) return;
    slot.indices.forEach((tileIdx, citySlotIdx) => {
      const cityInfo = country.cities[citySlotIdx] ?? country.cities[0];
      const price = slot.prices[citySlotIdx] ?? 100;
      if (cityInfo) {
        tilesByIndex.set(tileIdx, {
          index: tileIdx,
          type: 'city',
          name: cityInfo.name,
          groupId: country.id,
          price,
          icon: cityInfo.icon,
          rentTable: deriveRentTable(price),
        });
      }
    });
  });

  const tiles = Array.from({ length: 40 }, (_, i) => {
    const tile = tilesByIndex.get(i);
    if (!tile) {
      throw new Error(`Missing Mix-It-Up tile at index ${i}`);
    }
    return tile;
  });

  return {
    id: MIX_IT_UP_EDITION_ID,
    name: 'Mix-It-Up (Random World)',
    description: 'Draws 8 surprise countries ordered by prestige every match!',
    currencySymbol: '$',
    theme: {
      boardBg: '#ede9fe',
      centerBg: '#f5f3ff',
      accentColor: '#7c3aed',
    },
    groups,
    tiles,
    surpriseCards: CORE_WORLD_TOUR_EDITION.surpriseCards,
    luckyBagCards: CORE_WORLD_TOUR_EDITION.luckyBagCards,
  };
}
