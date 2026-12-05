import { describe, expect, it } from 'vitest';
import { rollTwoDice, shuffleWithSeed } from '../rng.js';

describe('deterministic PRNG', () => {
  it('produces identical dice sequences for the same seed', () => {
    let s1 = 12345;
    let s2 = 12345;
    const seq1: Array<[number, number]> = [];
    const seq2: Array<[number, number]> = [];

    for (let i = 0; i < 25; i++) {
      const r1 = rollTwoDice(s1);
      const r2 = rollTwoDice(s2);
      s1 = r1.nextState;
      s2 = r2.nextState;
      seq1.push(r1.dice);
      seq2.push(r2.dice);
      expect(r1.dice[0]).toBeGreaterThanOrEqual(1);
      expect(r1.dice[0]).toBeLessThanOrEqual(6);
      expect(r1.dice[1]).toBeGreaterThanOrEqual(1);
      expect(r1.dice[1]).toBeLessThanOrEqual(6);
    }

    expect(seq1).toEqual(seq2);
  });

  it('shuffles arrays deterministically per seed', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f'];
    const a = shuffleWithSeed(items, 99);
    const b = shuffleWithSeed(items, 99);
    expect(a.shuffled).toEqual(b.shuffled);
    expect(a.shuffled.sort()).toEqual([...items].sort());
  });
});
