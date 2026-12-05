/**
 * Deterministic 32-bit PRNG (Mulberry32) so game state stores rngState purely.
 */
export function nextRng(state: number): { value: number; nextState: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function rollDie(rngState: number): { die: number; nextState: number } {
  const { value, nextState } = nextRng(rngState);
  return { die: Math.floor(value * 6) + 1, nextState };
}

export function rollTwoDice(rngState: number): {
  dice: [number, number];
  nextState: number;
} {
  const first = rollDie(rngState);
  const second = rollDie(first.nextState);
  return {
    dice: [first.die, second.die],
    nextState: second.nextState,
  };
}

export function shuffleWithSeed<T>(
  items: readonly T[],
  rngState: number,
): { shuffled: T[]; nextState: number } {
  const result = [...items];
  let state = rngState;
  for (let i = result.length - 1; i > 0; i--) {
    const step = nextRng(state);
    state = step.nextState;
    const j = Math.floor(step.value * (i + 1));
    const current = result[i];
    const target = result[j];
    if (current !== undefined && target !== undefined) {
      result[i] = target;
      result[j] = current;
    }
  }
  return { shuffled: result, nextState: state };
}
