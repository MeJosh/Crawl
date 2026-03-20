import { describe, it, expect, beforeEach } from 'vitest';
import { SaveService } from '@/services/SaveService';
import type { StorageBackend } from '@/services/SaveService';

function makeMemoryStorage(): StorageBackend {
  const store: Record<string, string> = {};
  return {
    getItem: (key) => store[key] ?? null,
    setItem: (key, value) => { store[key] = value; },
    removeItem: (key) => { delete store[key]; },
  };
}

describe('SaveService', () => {
  let svc: SaveService;

  beforeEach(() => {
    svc = new SaveService(makeMemoryStorage());
  });

  describe('load()', () => {
    it('returns default save when storage is empty', () => {
      const data = svc.load();
      expect(data.gold).toBe(0);
      expect(data.runsCompleted).toBe(0);
      expect(data.runsAttempted).toBe(0);
      expect(data.version).toBe(1);
    });

    it('returns default save when storage contains invalid JSON', () => {
      const backend = makeMemoryStorage();
      backend.setItem('crawl_save', 'not-valid-json');
      const corruptSvc = new SaveService(backend);
      expect(corruptSvc.load().gold).toBe(0);
    });
  });

  describe('save() / load() round-trip', () => {
    it('persists and retrieves data correctly', () => {
      const data = svc.load();
      data.gold = 250;
      data.runsCompleted = 3;
      svc.save(data);
      const loaded = svc.load();
      expect(loaded.gold).toBe(250);
      expect(loaded.runsCompleted).toBe(3);
    });
  });

  describe('clear()', () => {
    it('removes saved data and reverts to defaults', () => {
      const data = svc.load();
      data.gold = 500;
      svc.save(data);
      svc.clear();
      expect(svc.load().gold).toBe(0);
    });
  });

  describe('addGold()', () => {
    it('increments gold by the specified amount', () => {
      svc.addGold(100);
      svc.addGold(50);
      expect(svc.load().gold).toBe(150);
    });
  });

  describe('recordRunAttempted()', () => {
    it('increments runsAttempted', () => {
      svc.recordRunAttempted();
      svc.recordRunAttempted();
      expect(svc.load().runsAttempted).toBe(2);
    });
  });

  describe('recordRunCompleted()', () => {
    it('increments runsCompleted', () => {
      svc.recordRunCompleted();
      expect(svc.load().runsCompleted).toBe(1);
    });
  });
});
