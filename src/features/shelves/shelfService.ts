import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { syncMeta, syncQueue } from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';
import { applyShelfLocationsToLocalBatches } from '@/features/medicines/medicineService';

export interface ShelfMedicineItem {
  medId?: string;
  medServerId?: number | null;
  brandName: string;
  genericName?: string;
  strength?: string;
  quantityAvailable?: number;
}

export interface ShelfRecord {
  id: string;
  shelfId: number | null;
  pharmacyId: string;
  name: string;
  rowNumber: string;
  columnNumber: string;
  shelfNumber: string;
  category: string;
  capacity: number;
  medicines: ShelfMedicineItem[];
  syncStatus: 'SYNCED' | 'PENDING' | 'FAILED';
  lastError?: string;
  updatedAt: number;
}

export interface SaveShelfInput {
  id?: string;
  shelfId?: number | null;
  pharmacyId?: string;
  name: string;
  rowNumber: string;
  columnNumber: string;
  shelfNumber: string;
  category: string;
  capacity: number;
  medicines: string[];
  replaceMedicines: boolean;
}

const SHELVES_CACHE_KEY = 'shelves_cache_v1';

export function formatShelfLabel(shelf: {
  name?: string;
  rowNumber?: string;
  columnNumber?: string;
  shelfNumber?: string;
}): string {
  const parts = [
    shelf.columnNumber ? `Col ${shelf.columnNumber}` : null,
    shelf.rowNumber ? `Row ${shelf.rowNumber}` : null,
    shelf.shelfNumber || null,
  ].filter(Boolean);
  if (parts.length > 0 && shelf.name) {
    return `${shelf.name} (${parts.join(', ')})`;
  }
  if (parts.length > 0) return parts.join(', ');
  return shelf.name || 'Not assigned';
}

async function getActivePharmacyId(): Promise<string> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, 'active_session'));
    if (rows[0]?.value) {
      const parsed = JSON.parse(rows[0].value);
      if (parsed.pharmacyId) return String(parsed.pharmacyId);
    }
  } catch {
    // Ignore parse error
  }
  return '';
}

async function loadAllShelvesMap(): Promise<Record<string, ShelfRecord>> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, SHELVES_CACHE_KEY));
    if (rows[0]?.value) {
      return JSON.parse(rows[0].value);
    }
  } catch {
    // Ignore parse error
  }
  return {};
}

async function saveAllShelvesMap(map: Record<string, ShelfRecord>): Promise<void> {
  await db
    .insert(syncMeta)
    .values({
      key: SHELVES_CACHE_KEY,
      value: JSON.stringify(map),
    })
    .onConflictDoUpdate({
      target: syncMeta.key,
      set: { value: JSON.stringify(map) },
    });
}

function mapApiMedicineItem(rawMed: any): ShelfMedicineItem | null {
  if (typeof rawMed === 'string') {
    const clean = rawMed.trim();
    return clean ? { brandName: clean } : null;
  }
  const brandName = String(
    rawMed?.brandName ??
      rawMed?.brand_name ??
      rawMed?.medicine_name ??
      rawMed?.medicineName ??
      rawMed?.name ??
      ''
  ).trim();
  if (!brandName) return null;

  const numericMedId =
    rawMed?.med_id != null
      ? Number(rawMed.med_id)
      : rawMed?.medId != null && !Number.isNaN(Number(rawMed.medId))
        ? Number(rawMed.medId)
        : null;

  return {
    medId: rawMed?.id != null ? String(rawMed.id) : rawMed?.med_id != null ? String(rawMed.med_id) : undefined,
    medServerId: numericMedId,
    brandName,
    genericName: rawMed?.genericName ?? rawMed?.generic_name,
    strength: rawMed?.strength,
    quantityAvailable:
      rawMed?.quantityAvailable ?? rawMed?.quantity_available ?? rawMed?.quantity,
  };
}

function mapApiShelfToRecord(raw: any, pharmacyId: string): ShelfRecord {
  const now = Date.now();
  const numericShelfId =
    raw?.shelf_id != null
      ? Number(raw.shelf_id)
      : raw?.id != null && !Number.isNaN(Number(raw.id))
        ? Number(raw.id)
        : null;

  const rawMeds = Array.isArray(raw?.medicines)
    ? raw.medicines
    : Array.isArray(raw?.assigned_medicines)
      ? raw.assigned_medicines
      : Array.isArray(raw?.items)
        ? raw.items
        : [];

  const medicines = rawMeds
    .map(mapApiMedicineItem)
    .filter((m: ShelfMedicineItem | null): m is ShelfMedicineItem => Boolean(m));

  return {
    id: numericShelfId != null ? `shelf-${numericShelfId}` : String(raw?.id || Crypto.randomUUID()),
    shelfId: numericShelfId,
    pharmacyId: String(raw?.pharmacy_id ?? raw?.pharmacyId ?? pharmacyId),
    name: String(raw?.name ?? raw?.shelf_name ?? raw?.rack_name ?? 'Shelf'),
    rowNumber: String(raw?.row_number ?? raw?.rowNumber ?? ''),
    columnNumber: String(raw?.column_number ?? raw?.columnNumber ?? ''),
    shelfNumber: String(raw?.shelf_number ?? raw?.shelfNumber ?? ''),
    category: String(raw?.category ?? raw?.category_name ?? 'General'),
    capacity: Number(raw?.capacity ?? 50),
    medicines,
    syncStatus: 'SYNCED',
    updatedAt: now,
  };
}

export async function getLocalShelves(pharmacyId?: string): Promise<ShelfRecord[]> {
  const activePharmacyId = pharmacyId ?? (await getActivePharmacyId());
  const map = await loadAllShelvesMap();
  return Object.values(map)
    .filter((s) => !activePharmacyId || s.pharmacyId === activePharmacyId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getLocalShelfById(id: string): Promise<ShelfRecord | null> {
  const map = await loadAllShelvesMap();
  return map[id] || null;
}

/**
 * Fetches shelves and their assigned medicines:
 * - Online: syncs pending shelves first, then calls `GET /api/shelves` (or `/api/shelves/medicines`).
 * - Offline / Fallback: reads locally cached shelves from SQLite.
 */
export async function fetchShelvesForPharmacy(pharmacyId?: string): Promise<{
  shelves: ShelfRecord[];
  fromServer: boolean;
  isOffline: boolean;
  errorMessage?: string;
}> {
  const activePharmacyId = pharmacyId ?? (await getActivePharmacyId());
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && activePharmacyId) {
    try {
      await syncPendingShelves();

      let res;
      try {
        res = await apiClient.get('/api/shelves', { timeout: 5000 });
      } catch (err: any) {
        if (err?.status === 404) {
          res = await apiClient.get('/api/shelves/medicines', { timeout: 5000 });
        } else {
          throw err;
        }
      }

      const rawList = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.shelves)
          ? res.data.shelves
          : Array.isArray(res.data?.data)
            ? res.data.data
            : null;

      if (rawList) {
        const existingMap = await loadAllShelvesMap();
        const remoteRecords = rawList.map((r: any) =>
          mapApiShelfToRecord(r, activePharmacyId)
        );
        const remoteIds = new Set(remoteRecords.map((r: ShelfRecord) => r.id));

        // Remove stale SYNCED shelves for this pharmacy no longer on server
        for (const [key, val] of Object.entries(existingMap)) {
          if (
            val.pharmacyId === activePharmacyId &&
            val.syncStatus === 'SYNCED' &&
            !remoteIds.has(key)
          ) {
            delete existingMap[key];
          }
        }

        for (const rec of remoteRecords) {
          if (existingMap[rec.id]?.syncStatus === 'PENDING') continue;
          existingMap[rec.id] = rec;
        }

        await saveAllShelvesMap(existingMap);
        await applyShelfLocationsToLocalBatches(
          activePharmacyId,
          remoteRecords.map((r: ShelfRecord) => ({
            medicineNames: r.medicines.map((m) => m.brandName),
            shelfLabel: formatShelfLabel(r),
          }))
        );
      }

      const local = await getLocalShelves(activePharmacyId);
      return { shelves: local, fromServer: true, isOffline: false };
    } catch (err: any) {
      const local = await getLocalShelves(activePharmacyId);
      return {
        shelves: local,
        fromServer: false,
        isOffline: Boolean(err?.isNetworkError),
        errorMessage: err.message,
      };
    }
  }

  const local = await getLocalShelves(activePharmacyId);
  return { shelves: local, fromServer: false, isOffline: !isOnline };
}

function buildShelfUpdatePayload(input: SaveShelfInput): Record<string, any> {
  const payload: Record<string, any> = {
    name: input.name.trim(),
    row_number: input.rowNumber.trim(),
    column_number: input.columnNumber.trim(),
    shelf_number: input.shelfNumber.trim(),
    category: input.category.trim() || 'General',
    capacity: Number(input.capacity),
    medicines: input.medicines.map((m) => m.trim()).filter(Boolean),
    replace_medicines: Boolean(input.replaceMedicines),
  };

  if (input.pharmacyId && !Number.isNaN(Number(input.pharmacyId))) {
    payload.pharmacy_id = Number(input.pharmacyId);
  }
  if (input.shelfId != null && !Number.isNaN(Number(input.shelfId))) {
    payload.shelf_id = Number(input.shelfId);
  }

  return payload;
}

async function postShelfUpdate(payload: Record<string, any>): Promise<any> {
  try {
    return await apiClient.post('/api/shelves/update', payload, { timeout: 6000 });
  } catch (err: any) {
    if (err?.status === 404) {
      return await apiClient.post('/api/shelves', payload, { timeout: 6000 });
    }
    throw err;
  }
}

/**
 * Creates or updates a shelf location and assigns medicines:
 * - Online: calls `POST /api/shelves/update` (falling back to `POST /api/shelves`).
 * - Offline / Network Error: saves locally with `PENDING` status and queues into `syncQueue`.
 */
export async function saveShelfOfflineFirst(input: SaveShelfInput): Promise<{
  success: boolean;
  synced: boolean;
  shelf?: ShelfRecord;
  message: string;
}> {
  const activePharmacyId = input.pharmacyId?.trim() || (await getActivePharmacyId());
  const cleanMeds = Array.from(
    new Set(input.medicines.map((m) => m.trim()).filter(Boolean))
  );

  const normalizedInput: SaveShelfInput = {
    ...input,
    pharmacyId: activePharmacyId,
    medicines: cleanMeds,
  };

  const payload = buildShelfUpdatePayload(normalizedInput);
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline) {
    try {
      const res = await postShelfUpdate(payload);
      const rawShelf = res.data?.shelf ?? res.data?.data ?? res.data;
      const mapped: ShelfRecord =
        rawShelf && (rawShelf.name || rawShelf.shelf_id || rawShelf.id)
          ? mapApiShelfToRecord(
              {
                ...rawShelf,
                medicines: rawShelf.medicines ?? cleanMeds,
              },
              activePharmacyId
            )
          : {
              id: input.id || (input.shelfId != null ? `shelf-${input.shelfId}` : Crypto.randomUUID()),
              shelfId: input.shelfId ?? null,
              pharmacyId: activePharmacyId,
              name: input.name.trim(),
              rowNumber: input.rowNumber.trim(),
              columnNumber: input.columnNumber.trim(),
              shelfNumber: input.shelfNumber.trim(),
              category: input.category.trim() || 'General',
              capacity: Number(input.capacity),
              medicines: cleanMeds.map((brandName) => ({ brandName })),
              syncStatus: 'SYNCED',
              updatedAt: Date.now(),
            };

      const map = await loadAllShelvesMap();
      if (input.id && input.id !== mapped.id && map[input.id]) {
        delete map[input.id];
      }
      map[mapped.id] = mapped;
      await saveAllShelvesMap(map);

      await applyShelfLocationsToLocalBatches(activePharmacyId, [
        {
          medicineNames: mapped.medicines.map((m) => m.brandName),
          shelfLabel: formatShelfLabel(mapped),
        },
      ]);

      return {
        success: true,
        synced: true,
        shelf: mapped,
        message: res.data?.message || 'Shelf location saved and medicines assigned.',
      };
    } catch (err: any) {
      if (!err?.isNetworkError) {
        return {
          success: false,
          synced: false,
          message: err.message || 'Validation or shelf capacity error.',
        };
      }
    }
  }

  // Offline save + queue
  const now = Date.now();
  const map = await loadAllShelvesMap();
  const localId = input.id || (input.shelfId != null ? `shelf-${input.shelfId}` : Crypto.randomUUID());
  const existing = map[localId];

  const mergedMedNames =
    !input.replaceMedicines && existing
      ? Array.from(
          new Set([
            ...existing.medicines.map((m) => m.brandName),
            ...cleanMeds,
          ])
        )
      : cleanMeds;

  const localRecord: ShelfRecord = {
    id: localId,
    shelfId: input.shelfId ?? existing?.shelfId ?? null,
    pharmacyId: activePharmacyId,
    name: input.name.trim(),
    rowNumber: input.rowNumber.trim(),
    columnNumber: input.columnNumber.trim(),
    shelfNumber: input.shelfNumber.trim(),
    category: input.category.trim() || 'General',
    capacity: Number(input.capacity),
    medicines: mergedMedNames.map((brandName) => ({ brandName })),
    syncStatus: 'PENDING',
    updatedAt: now,
  };

  map[localId] = localRecord;
  await saveAllShelvesMap(map);

  await applyShelfLocationsToLocalBatches(activePharmacyId, [
    {
      medicineNames: mergedMedNames,
      shelfLabel: formatShelfLabel(localRecord),
    },
  ]);

  await db.insert(syncQueue).values({
    id: Crypto.randomUUID(),
    entityType: 'SHELF',
    entityId: localId,
    action: input.id ? 'UPDATE' : 'INSERT',
    payloadJson: JSON.stringify({
      payload,
      localId,
      pharmacyId: activePharmacyId,
    }),
    retryCount: 0,
    createdAt: now,
  });

  return {
    success: true,
    synced: false,
    shelf: localRecord,
    message: 'Saved offline. Shelf will sync automatically when internet returns.',
  };
}

/**
 * Syncs offline-queued shelf updates to `POST /api/shelves/update`.
 */
export async function syncPendingShelves(): Promise<void> {
  const queued = await db
    .select()
    .from(syncQueue)
    .where(eq(syncQueue.entityType, 'SHELF'));

  for (const job of queued) {
    try {
      const parsed = JSON.parse(job.payloadJson);
      const { payload, localId, pharmacyId } = parsed;
      const res = await postShelfUpdate(payload);
      const rawShelf = res.data?.shelf ?? res.data?.data ?? res.data;

      const map = await loadAllShelvesMap();
      const existing = map[localId];
      if (rawShelf && (rawShelf.shelf_id != null || rawShelf.id != null)) {
        const mapped = mapApiShelfToRecord(
          {
            ...rawShelf,
            medicines: rawShelf.medicines ?? existing?.medicines ?? payload.medicines ?? [],
          },
          pharmacyId || existing?.pharmacyId || ''
        );
        if (localId !== mapped.id) {
          delete map[localId];
        }
        map[mapped.id] = mapped;
      } else if (existing) {
        map[localId] = {
          ...existing,
          syncStatus: 'SYNCED',
          lastError: undefined,
          updatedAt: Date.now(),
        };
      }
      await saveAllShelvesMap(map);
      await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
    } catch (err: any) {
      if (err?.isNetworkError) {
        await db
          .update(syncQueue)
          .set({
            retryCount: job.retryCount + 1,
            lastError: err.message || 'Network unavailable',
          })
          .where(eq(syncQueue.id, job.id));
      } else {
        const map = await loadAllShelvesMap();
        if (map[job.entityId]) {
          map[job.entityId] = {
            ...map[job.entityId],
            syncStatus: 'FAILED',
            lastError: err.message || 'Server rejected shelf update',
            updatedAt: Date.now(),
          };
          await saveAllShelvesMap(map);
        }
        await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
      }
    }
  }
}
