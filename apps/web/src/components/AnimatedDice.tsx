'use client';

import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../lib/motion';

interface AnimatedDiceProps {
  lastDice: [number, number] | null;
  rolling: boolean;
  rollKey?: number;
  canRollClick?: boolean;
  onRollClick?: () => void;
}

const PIP_MAP: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const ROLL_FACE_DELAYS_MS = [60, 125, 200, 290, 405, 550, 720];

function DieCube({
  value,
  rolling,
  justLanded,
  variant,
}: {
  value: number;
  rolling: boolean;
  justLanded: boolean;
  variant: 'a' | 'b';
}) {
  const pips = PIP_MAP[value] ?? [4];
  const rollClass = variant === 'a' ? 'animate-dice-roll' : 'animate-dice-roll-alt';
  return (
    <div className="relative flex flex-col items-center">
      <div
        aria-label={`Die showing ${value}`}
        className={`relative z-10 grid h-14 w-14 grid-cols-3 grid-rows-3 gap-1 rounded-2xl border-2 border-slate-200 bg-gradient-to-br from-white via-slate-50 to-slate-200 p-2 shadow-[0_6px_0_rgba(15,23,42,0.18),0_10px_20px_rgba(0,0,0,0.2)] transition-transform dark:border-amber-400/35 dark:from-slate-800 dark:via-slate-800 dark:to-slate-900 dark:shadow-[0_6px_0_rgba(2,6,23,0.9),0_10px_22px_rgba(0,0,0,0.45)] sm:h-16 sm:w-16 sm:p-2.5 ${
          rolling ? rollClass : justLanded ? 'animate-dice-land' : ''
        }`}
      >
        {Array.from({ length: 9 }).map((_, idx) => {
          const active = pips.includes(idx);
          return (
            <span
              key={idx}
              className={`rounded-full transition-opacity duration-75 ${
                active
                  ? value === 1
                    ? 'bg-rose-500 shadow-inner dark:bg-amber-400'
                    : 'bg-slate-900 shadow-inner dark:bg-amber-400'
                  : 'opacity-0'
              }`}
            />
          );
        })}
      </div>
      <span
        aria-hidden="true"
        className={`mt-1 h-1.5 w-10 rounded-full bg-slate-950/20 blur-[2px] transition-all duration-300 dark:bg-black/50 sm:w-12 ${
          rolling ? 'scale-75 opacity-60' : 'scale-100 opacity-100'
        }`}
      />
    </div>
  );
}

export function AnimatedDice({
  lastDice,
  rolling,
  rollKey = 0,
  canRollClick = false,
  onRollClick,
}: AnimatedDiceProps) {
  const [displayDice, setDisplayDice] = useState<[number, number]>(lastDice ?? [1, 6]);
  const [justLanded, setJustLanded] = useState(false);

  useEffect(() => {
    if (!rolling) {
      if (lastDice) {
        setDisplayDice(lastDice);
        setJustLanded(true);
        const timer = setTimeout(() => {
          setJustLanded(false);
        }, 360);
        return () => {
          clearTimeout(timer);
        };
      }
      return;
    }

    if (prefersReducedMotion()) {
      if (lastDice) {
        setDisplayDice(lastDice);
      }
      return;
    }

    const timers = ROLL_FACE_DELAYS_MS.map((delayMs) =>
      setTimeout(() => {
        setDisplayDice([Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1]);
      }, delayMs),
    );

    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [rolling, lastDice, rollKey]);

  const d1 = displayDice[0];
  const d2 = displayDice[1];
  const sum = d1 + d2;
  const isDoubles = !rolling && lastDice !== null && lastDice[0] === lastDice[1];

  const inner = (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-center gap-3 sm:gap-4">
        <DieCube
          key={rolling ? `a-${rollKey}` : 'a'}
          value={d1}
          rolling={rolling}
          justLanded={justLanded}
          variant="a"
        />
        <DieCube
          key={rolling ? `b-${rollKey}` : 'b'}
          value={d2}
          rolling={rolling}
          justLanded={justLanded}
          variant="b"
        />
      </div>
      {lastDice && !rolling && (
        <div
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-extrabold shadow-sm ${
            isDoubles
              ? 'bg-amber-400 text-slate-950'
              : 'bg-white/90 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
          }`}
        >
          <span>
            {d1} + {d2} = {sum}
          </span>
          {isDoubles && <span className="uppercase tracking-wide">· Doubles!</span>}
        </div>
      )}
    </div>
  );

  if (canRollClick && onRollClick) {
    return (
      <button
        type="button"
        onClick={onRollClick}
        aria-label="Click dice to roll"
        className="cursor-pointer rounded-3xl p-2 transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-amber-400"
      >
        {inner}
      </button>
    );
  }

  return inner;
}
