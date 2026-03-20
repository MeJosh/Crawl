const SAVE_KEY = 'crawl_save';

export interface SaveData {
  version: number;
  gold: number;
  runsCompleted: number;
  runsAttempted: number;
}

const DEFAULT_SAVE: SaveData = {
  version: 1,
  gold: 0,
  runsCompleted: 0,
  runsAttempted: 0,
};

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class SaveService {
  private backend: StorageBackend;

  constructor(backend: StorageBackend = localStorage) {
    this.backend = backend;
  }

  load(): SaveData {
    const raw = this.backend.getItem(SAVE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    try {
      return { ...DEFAULT_SAVE, ...JSON.parse(raw) } as SaveData;
    } catch {
      return { ...DEFAULT_SAVE };
    }
  }

  save(data: SaveData): void {
    this.backend.setItem(SAVE_KEY, JSON.stringify(data));
  }

  clear(): void {
    this.backend.removeItem(SAVE_KEY);
  }

  addGold(amount: number): SaveData {
    const data = this.load();
    data.gold += amount;
    this.save(data);
    return data;
  }

  recordRunAttempted(): SaveData {
    const data = this.load();
    data.runsAttempted += 1;
    this.save(data);
    return data;
  }

  recordRunCompleted(): SaveData {
    const data = this.load();
    data.runsCompleted += 1;
    this.save(data);
    return data;
  }
}
