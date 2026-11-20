import axios from 'axios';
import NetInfo from '@react-native-community/netinfo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { items, syncMeta } from '../db/schema';

// Resolves the backend URL dynamically:
// 1. Checks EXPO_PUBLIC_API_URL in .env
// 2. On Web, defaults to localhost:4000
// 3. In Expo Go / physical device, extracts Metro host IP (e.g. 192.168.0.193:4000)
// 4. On Android emulator, defaults to 10.0.2.2:4000
function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  if (Platform.OS === 'web') {
    return 'http://localhost:4000/api';
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    return `http://${host}:4000/api`;
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000/api';
  }

  return 'http://192.168.0.193:4000/api';
}

const API_URL = resolveApiUrl();

export type SyncState = 'IDLE' | 'SYNCING' | 'SUCCESS' | 'ERROR' | 'OFFLINE';
type SyncListener = (state: SyncState, message?: string) => void;

let currentSyncState: SyncState = 'IDLE';
const listeners = new Set<SyncListener>();

function setSyncState(state: SyncState, message?: string) {
  currentSyncState = state;
  listeners.forEach((listener) => listener(state, message));
}

export const syncEngine = {
  getApiUrl(): string {
    return API_URL;
  },

  subscribe(listener: SyncListener) {
    listeners.add(listener);
    listener(currentSyncState);
    return () => {
      listeners.delete(listener);
    };
  },

  getState(): SyncState {
    return currentSyncState;
  },

  async run(): Promise<{ success: boolean; message?: string }> {
    if (currentSyncState === 'SYNCING') {
      return { success: false, message: 'Sync already in progress' };
    }

    const netState = await NetInfo.fetch();
    if (!netState.isConnected || netState.isInternetReachable === false) {
      setSyncState('OFFLINE', 'Device is offline');
      return { success: false, message: 'Device is offline' };
    }

    setSyncState('SYNCING');
    try {
      // 1. PUSH: Fetch local pending rows
      const pending = await db
        .select()
        .from(items)
        .where(eq(items.syncStatus, 'PENDING'));

      if (pending.length > 0) {
        // Send batch to backend
        await axios.post(`${API_URL}/sync/push`, { changes: pending }, { timeout: 10000 });

        // Concurrency-safe status update:
        // Only mark SYNCED if the row's updatedAt matches what was pushed.
        for (const row of pending) {
          await db
            .update(items)
            .set({ syncStatus: 'SYNCED' })
            .where(and(eq(items.id, row.id), eq(items.updatedAt, row.updatedAt)));
        }
      }

      // 2. PULL: Fetch delta changes using cursor with pagination support
      let hasMore = true;
      while (hasMore) {
        const cursorRow = await db
          .select()
          .from(syncMeta)
          .where(eq(syncMeta.key, 'last_synced_at'));
        const since = cursorRow[0] ? Number(cursorRow[0].value) : 0;

        const { data } = await axios.get(`${API_URL}/sync/pull`, {
          params: { since, limit: 500 },
          timeout: 10000,
        });

        const changes = (data.changes ?? []) as Array<{
          id: string;
          title: string;
          notes: string | null;
          updatedAt: number;
          deletedAt: number | null;
        }>;

        for (const remote of changes) {
          const localRows = await db
            .select()
            .from(items)
            .where(eq(items.id, remote.id));
          const local = localRows[0];

          if (local) {
            // Last-Write-Wins check: protect local un-pushed edits
            if (local.syncStatus === 'PENDING' && local.updatedAt > remote.updatedAt) {
              continue;
            }

            // Remote is newer or local is already SYNCED -> update local record
            await db
              .update(items)
              .set({
                title: remote.title,
                notes: remote.notes,
                updatedAt: remote.updatedAt,
                deletedAt: remote.deletedAt,
                syncStatus: 'SYNCED',
              })
              .where(eq(items.id, remote.id));
          } else {
            // Insert remote record
            await db.insert(items).values({
              id: remote.id,
              title: remote.title,
              notes: remote.notes,
              updatedAt: remote.updatedAt,
              deletedAt: remote.deletedAt,
              syncStatus: 'SYNCED',
            });
          }
        }

        const nextCursor = data.nextCursor ?? data.serverTimestamp;
        if (nextCursor) {
          await db
            .insert(syncMeta)
            .values({ key: 'last_synced_at', value: String(nextCursor) })
            .onConflictDoUpdate({
              target: syncMeta.key,
              set: { value: String(nextCursor) },
            });
        }

        hasMore = Boolean(data.hasMore && changes.length > 0);
      }

      setSyncState('SUCCESS');
      return { success: true };
    } catch (error) {
      const axiosErr = error as any;
      const backendDetails = axiosErr.response?.data?.details || axiosErr.response?.data?.error;
      const rawMsg = backendDetails || (error as Error).message || 'Sync failed';
      console.log(`[SyncEngine] Sync failed against ${API_URL}:`, rawMsg);

      let displayMsg = rawMsg;
      if (rawMsg.includes('Network Error')) {
        displayMsg = `Cannot connect to ${API_URL}`;
      } else if (axiosErr.response?.status === 500 && backendDetails) {
        displayMsg = `Server error: ${backendDetails}`;
      }

      setSyncState('ERROR', displayMsg);
      return { success: false, message: displayMsg };
    }
  },
};
