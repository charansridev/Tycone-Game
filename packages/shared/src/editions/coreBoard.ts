import { deriveRentTable } from '../engine/rent.js';
import type { BoardTile, ColorGroup, Edition } from '../schemas/edition.js';

const GROUPS: ColorGroup[] = [
  { id: 'nepal', name: 'Nepal', flag: '🇳🇵', color: '#8b5cf6', houseCost: 50 },
  { id: 'vietnam', name: 'Vietnam', flag: '🇻🇳', color: '#06b6d4', houseCost: 50 },
  { id: 'brazil', name: 'Brazil', flag: '🇧🇷', color: '#ec4899', houseCost: 100 },
  { id: 'india', name: 'India', flag: '🇮🇳', color: '#f97316', houseCost: 100 },
  { id: 'italy', name: 'Italy', flag: '🇮🇹', color: '#ef4444', houseCost: 150 },
  { id: 'turkiye', name: 'Türkiye', flag: '🇹🇷', color: '#eab308', houseCost: 150 },
  { id: 'japan', name: 'Japan', flag: '🇯🇵', color: '#10b981', houseCost: 200 },
  { id: 'uae', name: 'UAE', flag: '🇦🇪', color: '#3b82f6', houseCost: 200 },
];

function city(
  index: number,
  name: string,
  groupId: string,
  price: number,
  icon: string,
): BoardTile {
  return {
    index,
    type: 'city',
    name,
    groupId,
    price,
    icon,
    rentTable: deriveRentTable(price),
  };
}

const TILES: BoardTile[] = [
  { index: 0, type: 'start', name: 'Start', subtitle: 'Collect Boarding Pass bonus', icon: '🛫' },
  city(1, 'Kathmandu', 'nepal', 60, '🛕'),
  { index: 2, type: 'lucky_bag', name: 'Lucky Bag', icon: '🎒' },
  city(3, 'Pokhara', 'nepal', 60, '🏔️'),
  { index: 4, type: 'tax', name: 'Income Tax', taxAmount: 200, icon: '🧾' },
  { index: 5, type: 'airport', name: 'Sunrise Intl', price: 200, icon: '✈️' },
  city(6, 'Hanoi', 'vietnam', 100, '🏮'),
  { index: 7, type: 'surprise', name: 'Surprise', icon: '🎁' },
  city(8, 'Da Nang', 'vietnam', 100, '🌉'),
  city(9, 'Ho Chi Minh City', 'vietnam', 120, '🛵'),
  { index: 10, type: 'timeout', name: 'Time-Out', subtitle: 'Just Visiting', icon: '⏳' },
  city(11, 'Salvador', 'brazil', 140, '🥁'),
  { index: 12, type: 'utility', name: 'Chai Stall', price: 150, icon: '🫖' },
  city(13, 'São Paulo', 'brazil', 140, '🏙️'),
  city(14, 'Rio de Janeiro', 'brazil', 160, '🏖️'),
  { index: 15, type: 'airport', name: 'Monsoon Intl', price: 200, icon: '✈️' },
  city(16, 'Goa', 'india', 180, '🌴'),
  { index: 17, type: 'lucky_bag', name: 'Lucky Bag', icon: '🎒' },
  city(18, 'Jaipur', 'india', 180, '🕌'),
  city(19, 'Mumbai', 'india', 200, '🎬'),
  { index: 20, type: 'holiday', name: 'Holiday', subtitle: 'Relax & unwind', icon: '⛱️' },
  city(21, 'Venice', 'italy', 220, '🛶'),
  { index: 22, type: 'surprise', name: 'Surprise', icon: '🎁' },
  city(23, 'Milan', 'italy', 220, '👗'),
  city(24, 'Rome', 'italy', 240, '🏛️'),
  { index: 25, type: 'airport', name: 'Horizon Intl', price: 200, icon: '✈️' },
  city(26, 'Cappadocia', 'turkiye', 260, '🎈'),
  city(27, 'Ankara', 'turkiye', 260, '🏰'),
  { index: 28, type: 'utility', name: 'Wi-Fi Tower', price: 150, icon: '📡' },
  city(29, 'Istanbul', 'turkiye', 280, '🕌'),
  { index: 30, type: 'go_to_timeout', name: 'Go To Time-Out', icon: '🚨' },
  city(31, 'Kyoto', 'japan', 300, '⛩️'),
  city(32, 'Osaka', 'japan', 300, '🏯'),
  { index: 33, type: 'lucky_bag', name: 'Lucky Bag', icon: '🎒' },
  city(34, 'Tokyo', 'japan', 320, '🗼'),
  { index: 35, type: 'airport', name: 'Aurora Intl', price: 200, icon: '✈️' },
  { index: 36, type: 'surprise', name: 'Surprise', icon: '🎁' },
  city(37, 'Abu Dhabi', 'uae', 350, '🏜️'),
  { index: 38, type: 'tax', name: 'Luxury Tax', taxAmount: 100, icon: '💎' },
  city(39, 'Dubai', 'uae', 400, '🌆'),
];

export const CORE_WORLD_TOUR_EDITION: Edition = {
  id: 'world-tour',
  name: 'World Tour',
  description: 'Circle the globe from Kathmandu to Dubai across 8 vibrant countries.',
  currencySymbol: '$',
  theme: {
    boardBg: '#fef9c3',
    centerBg: '#fffbeb',
    accentColor: '#f59e0b',
  },
  groups: GROUPS,
  tiles: TILES,
  surpriseCards: [],
  luckyBagCards: [],
};
