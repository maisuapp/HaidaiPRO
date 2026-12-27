import Dexie, { type EntityTable } from 'dexie';
import type { HaidaiSnapshot } from '../types';

export interface CachedSnapshotRow {
  id: string;
  snapshot: HaidaiSnapshot;
  savedAt: string;
}

class HaidaiOfflineDB extends Dexie {
  cache!: EntityTable<CachedSnapshotRow, 'id'>;

  constructor() {
    super('haidaipro-offline-cache');
    this.version(1).stores({
      cache: 'id, savedAt',
    });
  }
}

const offlineDb = new HaidaiOfflineDB();

export async function saveOfflineSnapshot(snapshot: HaidaiSnapshot): Promise<void> {
  try {
    await offlineDb.cache.put({
      id: 'latest',
      snapshot,
      savedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore storage quota issues on restricted browsers
  }
}

export async function loadOfflineSnapshot(): Promise<CachedSnapshotRow | undefined> {
  try {
    return await offlineDb.cache.get('latest');
  } catch {
    return undefined;
  }
}

export async function clearOfflineCache(): Promise<void> {
  try {
    await offlineDb.cache.clear();
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem('haidai_actor_name');
    localStorage.removeItem('haidai_pin_hash');
    localStorage.removeItem('haidai_pin_enabled');
  } catch {
    // Ignore
  }
}
