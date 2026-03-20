import { describe, it, expect } from 'vitest';
import { RNG } from '@/utils/rng';

describe('RNG', () => {
  describe('determinism', () => {
    it('produces the same sequence for the same numeric seed', () => {
      const rng1 = new RNG(42);
      const rng2 = new RNG(42);
      const seq1 = Array.from({ length: 10 }, () => rng1.next());
      const seq2 = Array.from({ length: 10 }, () => rng2.next());
      expect(seq1).toEqual(seq2);
    });

    it('produces a known fixed sequence for seed 42 (regression)', () => {
      const rng = new RNG(42);
      const values = Array.from({ length: 5 }, () => rng.next());
      // Snapshot: lock this sequence so refactors don't silently change outputs
      expect(values).toMatchSnapshot();
    });

    it('produces different sequences for different seeds', () => {
      const rng1 = new RNG(1);
      const rng2 = new RNG(2);
      const seq1 = Array.from({ length: 5 }, () => rng1.next());
      const seq2 = Array.from({ length: 5 }, () => rng2.next());
      expect(seq1).not.toEqual(seq2);
    });
  });

  describe('next()', () => {
    it('returns values in [0, 1)', () => {
      const rng = new RNG(99);
      for (let i = 0; i < 1000; i++) {
        const v = rng.next();
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(1);
      }
    });
  });

  describe('nextInt()', () => {
    it('returns integers within [min, max] inclusive', () => {
      const rng = new RNG(7);
      for (let i = 0; i < 1000; i++) {
        const v = rng.nextInt(3, 9);
        expect(v).toBeGreaterThanOrEqual(3);
        expect(v).toBeLessThanOrEqual(9);
        expect(Number.isInteger(v)).toBe(true);
      }
    });

    it('returns min when min === max', () => {
      const rng = new RNG(1);
      expect(rng.nextInt(5, 5)).toBe(5);
    });
  });

  describe('RNG.fromString()', () => {
    it('produces the same sequence for the same string seed', () => {
      const rng1 = RNG.fromString('dungeon-01');
      const rng2 = RNG.fromString('dungeon-01');
      const seq1 = Array.from({ length: 5 }, () => rng1.next());
      const seq2 = Array.from({ length: 5 }, () => rng2.next());
      expect(seq1).toEqual(seq2);
    });

    it('produces different sequences for different string seeds', () => {
      const rng1 = RNG.fromString('dungeon-01');
      const rng2 = RNG.fromString('dungeon-02');
      const seq1 = Array.from({ length: 5 }, () => rng1.next());
      const seq2 = Array.from({ length: 5 }, () => rng2.next());
      expect(seq1).not.toEqual(seq2);
    });
  });
});
