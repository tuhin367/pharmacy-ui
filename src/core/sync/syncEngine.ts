import NetInfo from '@react-native-community/netinfo';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { items, syncMeta } from '../db/schema';
import {
  apiClient,
  getCurrentApiUrl,
  loadRuntimeApiUrl,
  setRuntimeApiUrl,
} from '../api/apiClient';
import { syncPendingSuppliers, fetchSuppliersForPharmacy } from '@/features/suppliers/supplierService';
import {
  syncPendingInventoryUpdates,
  fetchMedicinesOfflineFirst,
} from '@/features/medicines/medicineService';
import { syncPendingBills, fetchBillsForPharmacy } from '@/features/bills/billService';
import { syncPendingShelves, fetchShelvesForPharmacy } from '@/features/shelves/shelfService';
import { syncPendingStaffActions, fetchStaffForPharmacy } from '@/features/staff/staffService';
import { fetchNearbyAndOtherPharmacies } from '@/features/pharmacies/pharmacyService';

export type SyncState = 'IDLE' | 'SYNCING' | 'SUCCESS' | 'ERROR' | 'OFFLINE';
type SyncListener = (state: SyncState, message?: string) => void;

export interface PendingRegistrationPayload {
  type: 'owner' | 'user';
  data: {
    fullName: string;
    phone: string;
    email?: string;
    password: string;
    // Owner specific:
    pharmacyName?: string;
    drugLicense?: string;
    address?: string;
    // User specific:
    designation?: 'staff' | 'customer';
    storeId?: string;
  };
  registeredAt: number;
}

export interface AuthSession {
  token: string;
  userId: string;
  fullName: string;
  phone: string;
  email?: string;
  role: 'owner' | 'staff' | 'customer' | 'manager';
  pharmacyId?: string;
  pharmacyName?: string;
  designation?: string;
  workerId?: string;
}

export function buildAuthSession(
  resData: any,
  fallback: {
    fullName?: string;
    phone?: string;
    email?: string;
    role?: AuthSession['role'];
    pharmacyId?: string;
    pharmacyName?: string;
    designation?: string;
  } = {}
): AuthSession {
  const userObj = resData?.user ?? {};
  const pharmacyObj = resData?.pharmacy ?? {};
  const workerObj = resData?.worker ?? {};

  const rawDesignation = String(
    workerObj.designation ?? fallback.designation ?? ''
  ).toLowerCase();
  const rawRole = String(
    resData?.role ?? userObj.role ?? fallback.role ?? 'staff'
  ).toLowerCase();

  let normalizedRole: AuthSession['role'] = 'staff';
  if (rawRole.includes('owner') || rawDesignation.includes('owner')) {
    normalizedRole = 'owner';
  } else if (rawRole.includes('manager') || rawDesignation.includes('manager')) {
    normalizedRole = 'manager';
  } else if (
    resData?.customer ||
    rawRole.includes('customer') ||
    rawDesignation.includes('customer')
  ) {
    normalizedRole = 'customer';
  }

  return {
    token: resData?.token || resData?.accessToken || resData?.access_token || `token-${Date.now()}`,
    userId: String(userObj.user_id ?? userObj.id ?? `user-${Date.now()}`),
    fullName: userObj.full_name || userObj.fullName || fallback.fullName || 'User',
    phone: userObj.phone || fallback.phone || '',
    email: userObj.email || fallback.email,
    role: normalizedRole,
    pharmacyId:
      pharmacyObj.pharmacy_id != null
        ? String(pharmacyObj.pharmacy_id)
        : pharmacyObj.id != null
          ? String(pharmacyObj.id)
          : workerObj.pharmacy_id != null
            ? String(workerObj.pharmacy_id)
            : workerObj.pharmacyId != null
              ? String(workerObj.pharmacyId)
              : fallback.pharmacyId,
    pharmacyName: pharmacyObj.pharmacy_name || pharmacyObj.pharmacyName || fallback.pharmacyName,
    designation: workerObj.designation || fallback.designation || (normalizedRole === 'owner' ? 'Owner' : normalizedRole === 'customer' ? 'Customer' : 'Staff'),
    workerId:
      workerObj.worker_id != null
        ? String(workerObj.worker_id)
        : workerObj.id != null
          ? String(workerObj.id)
          : undefined,
  };
}

let currentSyncState: SyncState = 'IDLE';
let lastSyncMessage: string | undefined;
const listeners = new Set<SyncListener>();

function setSyncState(state: SyncState, message?: string) {
  currentSyncState = state;
  lastSyncMessage = message;
  listeners.forEach((listener) => listener(state, message));
}

async function getActiveSessionFromDb(): Promise<AuthSession | null> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, 'active_session'));
    if (rows[0]?.value) {
      return JSON.parse(rows[0].value) as AuthSession;
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

/**
 * Optional legacy `items` delta sync (skipped gracefully if the NestJS + MySQL
 * backend exposes domain REST endpoints instead of `/api/sync/pull`).
 */
async function syncLegacyItemsIfSupported(): Promise<void> {
  try {
    const pending = await db
      .select()
      .from(items)
      .where(eq(items.syncStatus, 'PENDING'));

    if (pending.length > 0) {
      await apiClient.post('/sync/push', { changes: pending }, { timeout: 5000 });
      for (const row of pending) {
        await db
          .update(items)
          .set({ syncStatus: 'SYNCED' })
          .where(and(eq(items.id, row.id), eq(items.updatedAt, row.updatedAt)));
      }
    }

    let hasMore = true;
    while (hasMore) {
      const cursorRow = await db
        .select()
        .from(syncMeta)
        .where(eq(syncMeta.key, 'last_synced_at'));
      const since = cursorRow[0] ? Number(cursorRow[0].value) : 0;

      const { data } = await apiClient.get('/sync/pull', {
        params: { since, limit: 500 },
        timeout: 5000,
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
          if (local.syncStatus === 'PENDING' && local.updatedAt > remote.updatedAt) {
            continue;
          }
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
  } catch (err: any) {
    // MySQL NestJS backend uses domain endpoints (/api/inventory, /api/bills, etc.);
    // ignore 404/401 on legacy starter `/sync/pull`, but propagate real network failures.
    if (err?.isNetworkError) {
      throw err;
    }
  }
}

export const syncEngine = {
  getApiUrl(): string {
    return getCurrentApiUrl();
  },

  async setCustomApiUrl(url: string | null): Promise<string> {
    const updated = await setRuntimeApiUrl(url);
    return updated;
  },

  subscribe(listener: SyncListener) {
    listeners.add(listener);
    listener(currentSyncState, lastSyncMessage);
    return () => {
      listeners.delete(listener);
    };
  },

  getState(): SyncState {
    return currentSyncState;
  },

  getLastMessage(): string | undefined {
    return lastSyncMessage;
  },

  async syncPendingRegistration(): Promise<{
    success: boolean;
    session?: AuthSession;
    isOffline?: boolean;
    message?: string;
  }> {
    try {
      const pendingRow = await db
        .select()
        .from(syncMeta)
        .where(eq(syncMeta.key, 'pending_registration'));

      if (pendingRow.length === 0 || !pendingRow[0].value) {
        return { success: true, message: 'No pending registration' };
      }

      const pending: PendingRegistrationPayload = JSON.parse(pendingRow[0].value);

      const netState = await NetInfo.fetch();
      if (!netState.isConnected || netState.isInternetReachable === false) {
        return {
          success: false,
          isOffline: true,
          message: 'Device is offline. Turn on internet connection to verify account.',
        };
      }

      let resData: any = null;

      if (pending.type === 'owner') {
        const ownerPayload: Record<string, any> = {
          account_type: 'pharmacy_owner',
          pharmacy_name: pending.data.pharmacyName,
          address: pending.data.address,
          full_name: pending.data.fullName,
          phone: pending.data.phone,
          password: pending.data.password,
          confirm_password: pending.data.password,
        };
        if (pending.data.drugLicense) {
          ownerPayload.license_number = pending.data.drugLicense;
        }
        if (pending.data.email) {
          ownerPayload.email = pending.data.email;
        }
        const res = await apiClient.post('/api/auth/register/owner', ownerPayload);
        resData = res.data;
      } else {
        const userPayload: Record<string, any> = {
          account_type: 'user',
          designation: pending.data.designation || 'staff',
          full_name: pending.data.fullName,
          phone: pending.data.phone,
          password: pending.data.password,
          confirm_password: pending.data.password,
        };
        if (pending.data.email) {
          userPayload.email = pending.data.email;
        }
        if (pending.data.storeId) {
          userPayload.store_id = pending.data.storeId;
        }
        const res = await apiClient.post('/api/auth/register/user', userPayload);
        resData = res.data;
      }

      const sessionData = buildAuthSession(resData, {
        fullName: pending.data.fullName,
        phone: pending.data.phone,
        email: pending.data.email,
        role: pending.type === 'owner' ? 'owner' : (pending.data.designation || 'staff'),
        pharmacyId: pending.data.storeId,
        pharmacyName: pending.data.pharmacyName,
        designation:
          pending.type === 'owner'
            ? 'Owner'
            : pending.data.designation === 'customer'
              ? 'Customer'
              : 'Staff',
      });

      await db
        .insert(syncMeta)
        .values({
          key: 'active_session',
          value: JSON.stringify(sessionData),
        })
        .onConflictDoUpdate({
          target: syncMeta.key,
          set: { value: JSON.stringify(sessionData) },
        });

      await db.delete(syncMeta).where(eq(syncMeta.key, 'pending_registration'));

      return {
        success: true,
        session: sessionData,
        message: 'Account successfully registered and verified on server!',
      };
    } catch (err: any) {
      const isNetwork =
        Boolean(err?.isNetworkError) ||
        err.message?.includes('Network Error') ||
        err.message?.includes('Cannot reach backend') ||
        err.code === 'ERR_NETWORK';

      return {
        success: false,
        isOffline: isNetwork,
        message: err.message || 'Failed to sync account with backend.',
      };
    }
  },

  async run(): Promise<{ success: boolean; message?: string }> {
    if (currentSyncState === 'SYNCING') {
      return { success: false, message: 'Sync already in progress' };
    }

    const activeApiUrl = await loadRuntimeApiUrl();

    const netState = await NetInfo.fetch();
    if (!netState.isConnected || netState.isInternetReachable === false) {
      setSyncState('OFFLINE', 'Device is offline');
      return { success: false, message: 'Device is offline' };
    }

    setSyncState('SYNCING');
    try {
      // 1. Verify NestJS + MySQL server reachability first via lightweight health/pharmacies ping
      try {
        await apiClient.get('/api/pharmacies', { params: { limit: 1 }, timeout: 4500 });
      } catch (pingErr: any) {
        if (pingErr?.isNetworkError) {
          throw pingErr;
        }
        // Any HTTP response (e.g. 401/404) confirms NestJS server is reachable
      }

      // 2. PUSH all offline queues to MySQL via NestJS REST endpoints
      await syncEngine.syncPendingRegistration();
      await syncPendingSuppliers();
      await syncPendingInventoryUpdates();
      await syncPendingBills();
      await syncPendingShelves();
      await syncPendingStaffActions();

      // 3. PULL fresh MySQL data into local SQLite for authenticated users
      const session = await getActiveSessionFromDb();
      if (session) {
        const pharmacyId = session.pharmacyId || '';
        const isCustomer = session.role === 'customer';
        const isAdmin = session.role === 'owner' || session.role === 'manager';

        await Promise.allSettled([
          fetchMedicinesOfflineFirst({ role: session.role, pharmacyId }),
          fetchNearbyAndOtherPharmacies(pharmacyId),
          ...(!isCustomer
            ? [
                fetchSuppliersForPharmacy(),
                fetchBillsForPharmacy(pharmacyId),
                fetchShelvesForPharmacy(pharmacyId),
              ]
            : []),
          ...(isAdmin ? [fetchStaffForPharmacy({ pharmacyId })] : []),
        ]);
      }

      // 4. Optional legacy starter `items` sync (404-tolerant for MySQL NestJS backend)
      await syncLegacyItemsIfSupported();

      await db
        .insert(syncMeta)
        .values({ key: 'last_synced_at', value: String(Date.now()) })
        .onConflictDoUpdate({
          target: syncMeta.key,
          set: { value: String(Date.now()) },
        });

      setSyncState('SUCCESS', `Synced with MySQL backend (${activeApiUrl})`);
      return { success: true, message: 'Synced with MySQL backend' };
    } catch (error: any) {
      const rawMsg = error.message || 'Sync failed';
      console.log(`[SyncEngine] Sync error against ${activeApiUrl}:`, rawMsg);

      let displayMsg = rawMsg;
      if (
        error?.isNetworkError ||
        rawMsg.includes('Network Error') ||
        rawMsg.includes('Cannot reach backend')
      ) {
        displayMsg = `Cannot connect to NestJS/MySQL server at ${activeApiUrl}`;
      }

      setSyncState('ERROR', displayMsg);
      return { success: false, message: displayMsg };
    }
  },
};
