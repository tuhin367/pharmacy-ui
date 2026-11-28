import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/core/db/client';
import {
  meds,
  medBatch,
  stock,
  medsCategory,
  pharmacy,
  pharmacyWorker,
  user,
  dealer,
  syncMeta,
} from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';
import { DashboardRole, MedicineWithStock } from '@/features/dashboard/types';

export interface MedicineScopeOptions {
  role?: DashboardRole | string;
  pharmacyId?: string;
}

export interface MedicineLoadResult {
  medicines: MedicineWithStock[];
  isOnline: boolean;
  syncedFromServer: boolean;
  sourceLabel: string;
}

const DEMO_PURGE_KEY = 'demo_cache_purged_v1';
const LEGACY_DEMO_MED_NAMES = [
  'Napa Extra',
  'Seclo 20',
  'Moxaclav 625',
  'Fexo 120',
  'Alatrol',
];
const LEGACY_DEMO_STAFF_PHONES = ['01711223344', '01822334455', '01933445566'];

/**
 * One-time cleanup of any legacy demo/cache rows previously seeded into SQLite.
 * Preserves real user data and any PENDING offline mutations.
 */
export async function purgeLegacyDemoCacheOnce(): Promise<void> {
  try {
    const flag = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, DEMO_PURGE_KEY));
    if (flag[0]?.value === 'true') {
      return;
    }

    // 1. Remove any legacy demo batches & their stock rows
    const demoBatches = await db
      .select()
      .from(medBatch)
      .where(eq(medBatch.pharmacyId, 'STORE-DEMO-01'));
    const demoBatchIds = demoBatches.map((b) => b.id);
    if (demoBatchIds.length > 0) {
      await db.delete(stock).where(inArray(stock.batchId, demoBatchIds));
      await db.delete(medBatch).where(inArray(medBatch.id, demoBatchIds));
    }

    // 2. Remove unlinked SYNCED legacy demo medicines without a serverId
    await db
      .delete(meds)
      .where(
        and(
          inArray(meds.brandName, LEGACY_DEMO_MED_NAMES),
          eq(meds.syncStatus, 'SYNCED'),
          isNull(meds.serverId)
        )
      );

    // 3. Remove legacy demo staff rows without a serverId
    const demoUsers = await db
      .select()
      .from(user)
      .where(
        and(
          inArray(user.phone, LEGACY_DEMO_STAFF_PHONES),
          eq(user.syncStatus, 'SYNCED'),
          isNull(user.serverId)
        )
      );
    const demoUserIds = demoUsers.map((u) => u.id);
    if (demoUserIds.length > 0) {
      await db
        .delete(pharmacyWorker)
        .where(
          and(
            inArray(pharmacyWorker.userId, demoUserIds),
            eq(pharmacyWorker.syncStatus, 'SYNCED'),
            isNull(pharmacyWorker.serverId)
          )
        );
      await db.delete(user).where(inArray(user.id, demoUserIds));
    }

    await db
      .insert(syncMeta)
      .values({ key: DEMO_PURGE_KEY, value: 'true' })
      .onConflictDoUpdate({
        target: syncMeta.key,
        set: { value: 'true' },
      });
  } catch (err) {
    console.warn('[MedicineService] Legacy demo cache purge skipped:', err);
  }
}

/**
 * Clears all locally cached SYNCED records (medicines, batches, stock, categories,
 * pharmacies, suppliers, staff) while keeping active auth session and PENDING offline items.
 */
export async function clearLocalCacheData(): Promise<void> {
  const syncedBatches = await db
    .select()
    .from(medBatch)
    .where(eq(medBatch.syncStatus, 'SYNCED'));
  const syncedBatchIds = syncedBatches.map((b) => b.id);

  if (syncedBatchIds.length > 0) {
    await db
      .delete(stock)
      .where(and(eq(stock.syncStatus, 'SYNCED'), inArray(stock.batchId, syncedBatchIds)));
  } else {
    await db.delete(stock).where(eq(stock.syncStatus, 'SYNCED'));
  }

  await db.delete(medBatch).where(eq(medBatch.syncStatus, 'SYNCED'));
  await db.delete(meds).where(eq(meds.syncStatus, 'SYNCED'));
  await db.delete(medsCategory).where(eq(medsCategory.syncStatus, 'SYNCED'));
  await db.delete(pharmacy).where(eq(pharmacy.syncStatus, 'SYNCED'));
  await db.delete(dealer).where(eq(dealer.syncStatus, 'SYNCED'));
  await db.delete(pharmacyWorker).where(eq(pharmacyWorker.syncStatus, 'SYNCED'));
  await db.delete(user).where(eq(user.syncStatus, 'SYNCED'));
  await db.delete(syncMeta).where(eq(syncMeta.key, 'last_synced_at'));
}

async function getSessionPharmacyMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, 'active_session'));
    if (rows[0]?.value) {
      const parsed = JSON.parse(rows[0].value);
      if (parsed.pharmacyId && parsed.pharmacyName) {
        map.set(String(parsed.pharmacyId), String(parsed.pharmacyName));
      }
    }
  } catch {
    // Ignore parse error
  }
  return map;
}

/**
 * Reads medicines from local SQLite:
 * - Owner / Manager / Staff: strictly scoped to `scope.pharmacyId` batches.
 * - Customer: shows batches across all pharmacies with each batch's `pharmacyName`.
 */
export async function getLocalMedicines(
  scope: MedicineScopeOptions = {}
): Promise<MedicineWithStock[]> {
  await purgeLegacyDemoCacheOnce();

  const normalizedRole = String(scope.role || 'staff').toLowerCase();
  const isCustomer = normalizedRole.includes('customer');
  const targetPharmacyId = String(scope.pharmacyId || '').trim();

  // Owner / Manager / Staff must only see their own pharmacy's inventory
  if (!isCustomer && !targetPharmacyId) {
    return [];
  }

  const [allMeds, allBatches, allStock, allCats, allPharmacies, sessionPharmacies] =
    await Promise.all([
      db.select().from(meds),
      db.select().from(medBatch),
      db.select().from(stock),
      db.select().from(medsCategory),
      db.select().from(pharmacy),
      getSessionPharmacyMap(),
    ]);

  const medsById = new Map(
    allMeds.filter((m) => !m.deletedAt).map((m) => [m.id, m])
  );
  const stockByBatchId = new Map(allStock.map((s) => [s.batchId, s]));
  const catsById = new Map(allCats.map((c) => [c.id, c]));

  const pharmacyNameById = new Map<string, string>(sessionPharmacies);
  for (const p of allPharmacies) {
    if (p.status !== 'deleted') {
      pharmacyNameById.set(p.id, p.pharmacyName);
      if (p.serverId != null) {
        pharmacyNameById.set(String(p.serverId), p.pharmacyName);
      }
    }
  }

  const scopedBatches = allBatches.filter((b) => {
    if (b.deletedAt) return false;
    if (!medsById.has(b.medId)) return false;
    if (isCustomer) return true;
    return b.pharmacyId === targetPharmacyId;
  });

  return scopedBatches.map((batch) => {
    const med = medsById.get(batch.medId)!;
    const st = stockByBatchId.get(batch.id);
    const cat = catsById.get(med.categoryId);
    const resolvedPharmacyName =
      pharmacyNameById.get(batch.pharmacyId) ||
      (batch.pharmacyId ? `Pharmacy #${batch.pharmacyId}` : 'Pharmacy');

    return {
      id: med.id,
      batchId: batch.id,
      pharmacyId: batch.pharmacyId,
      pharmacyName: resolvedPharmacyName,
      brandName: med.brandName,
      genericName: med.genericName,
      strength: med.strength,
      dosageForm: med.dosageForm,
      barcode: med.barcode,
      unitType: med.unitType,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      sellingPrice: batch.sellingPrice,
      quantityAvailable: st ? st.quantityAvailable : 0,
      shelfLocation: 'Not assigned',
      categoryName: cat?.categoryName || 'General',
    };
  });
}

/**
 * Upserts remote inventory rows (including pharmacy metadata) into local SQLite
 * while protecting un-pushed local edits (`syncStatus === 'PENDING'`).
 */
async function cacheRemoteInventoryToLocal(
  rawList: any[],
  defaultPharmacyId: string,
  isCustomer: boolean
): Promise<void> {
  const now = Date.now();
  const existingCats = await db.select().from(medsCategory);
  let fallbackCategoryId = existingCats[0]?.id;

  if (!fallbackCategoryId) {
    fallbackCategoryId = Crypto.randomUUID();
    await db.insert(medsCategory).values({
      id: fallbackCategoryId,
      categoryName: 'General',
      description: 'Default medicine category',
      updatedAt: now,
      syncStatus: 'SYNCED',
    });
  }

  const seenRemoteBatchIds = new Set<string>();

  for (const raw of rawList) {
    const brandName = String(raw.brandName ?? raw.brand_name ?? raw.name ?? '').trim();
    if (!brandName) continue;

    const itemPharmacyId = String(
      raw.pharmacyId ??
        raw.pharmacy_id ??
        raw.pharmacy?.id ??
        raw.pharmacy?.pharmacy_id ??
        defaultPharmacyId ??
        ''
    ).trim();

    if (!itemPharmacyId) continue;
    if (!isCustomer && defaultPharmacyId && itemPharmacyId !== defaultPharmacyId) {
      continue;
    }

    const itemPharmacyName = String(
      raw.pharmacyName ??
        raw.pharmacy_name ??
        raw.pharmacy?.pharmacyName ??
        raw.pharmacy?.pharmacy_name ??
        ''
    ).trim();

    if (itemPharmacyName) {
      await db
        .insert(pharmacy)
        .values({
          id: itemPharmacyId,
          serverId: !Number.isNaN(Number(itemPharmacyId)) ? Number(itemPharmacyId) : null,
          pharmacyName: itemPharmacyName,
          phone: String(raw.pharmacy?.phone ?? ''),
          address: String(raw.pharmacy?.address ?? ''),
          status: 'active',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        })
        .onConflictDoUpdate({
          target: pharmacy.id,
          set: {
            pharmacyName: itemPharmacyName,
            updatedAt: now,
            syncStatus: 'SYNCED',
          },
        });
    }

    const medId = String(raw.id ?? raw.med_id ?? raw.medId ?? Crypto.randomUUID());
    const existingMed = await db.select().from(meds).where(eq(meds.id, medId));
    if (existingMed[0]?.syncStatus !== 'PENDING') {
      const catName = String(raw.categoryName ?? raw.category_name ?? raw.category ?? '').trim();
      let categoryId = String(raw.categoryId ?? raw.category_id ?? '');
      if (!categoryId && catName) {
        const matchedCat = existingCats.find(
          (c) => c.categoryName.toLowerCase() === catName.toLowerCase()
        );
        if (matchedCat) {
          categoryId = matchedCat.id;
        } else {
          categoryId = Crypto.randomUUID();
          await db.insert(medsCategory).values({
            id: categoryId,
            categoryName: catName,
            updatedAt: now,
            syncStatus: 'SYNCED',
          });
          existingCats.push({
            id: categoryId,
            serverId: null,
            categoryName: catName,
            description: null,
            updatedAt: now,
            deletedAt: null,
            syncStatus: 'SYNCED',
          });
        }
      }
      if (!categoryId) {
        categoryId = fallbackCategoryId;
      }

      const genericName = String(raw.genericName ?? raw.generic_name ?? 'Generic');
      const strength = String(raw.strength ?? '');
      const dosageForm = String(raw.dosageForm ?? raw.dosage_form ?? 'Tablet');
      const unitType = String(raw.unitType ?? raw.unit_type ?? 'Strip');
      const barcode = raw.barcode != null ? String(raw.barcode) : null;

      await db
        .insert(meds)
        .values({
          id: medId,
          serverId:
            raw.serverId ?? (Number.isFinite(Number(raw.med_id)) ? Number(raw.med_id) : null),
          categoryId,
          brandName,
          genericName,
          strength,
          dosageForm,
          manufacturer: raw.manufacturer ? String(raw.manufacturer) : null,
          barcode,
          unitsPerPack: raw.unitsPerPack != null ? Number(raw.unitsPerPack) : null,
          unitType,
          createdAt: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        })
        .onConflictDoUpdate({
          target: meds.id,
          set: {
            categoryId,
            brandName,
            genericName,
            strength,
            dosageForm,
            barcode,
            unitType,
            updatedAt: now,
            syncStatus: 'SYNCED',
          },
        });
    }

    const batchId = String(
      raw.batchId ?? raw.batch_id ?? `batch-${itemPharmacyId}-${medId}`
    );
    seenRemoteBatchIds.add(batchId);

    const existingBatch = await db.select().from(medBatch).where(eq(medBatch.id, batchId));
    if (existingBatch[0]?.syncStatus !== 'PENDING') {
      const sellingPrice = Number(raw.sellingPrice ?? raw.selling_price ?? raw.price ?? 0);
      const purchasePrice = Number(
        raw.purchasePrice ?? raw.purchase_price ?? Math.max(0, sellingPrice * 0.8)
      );
      await db
        .insert(medBatch)
        .values({
          id: batchId,
          pharmacyId: itemPharmacyId,
          medId,
          batchNumber: String(raw.batchNumber ?? raw.batch_number ?? ''),
          expiryDate: String(raw.expiryDate ?? raw.expiry_date ?? ''),
          purchasePrice,
          sellingPrice,
          createdAt: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        })
        .onConflictDoUpdate({
          target: medBatch.id,
          set: {
            pharmacyId: itemPharmacyId,
            batchNumber: String(raw.batchNumber ?? raw.batch_number ?? ''),
            expiryDate: String(raw.expiryDate ?? raw.expiry_date ?? ''),
            sellingPrice,
            updatedAt: now,
            syncStatus: 'SYNCED',
          },
        });
    }

    const existingStock = await db.select().from(stock).where(eq(stock.batchId, batchId));
    if (existingStock[0]?.syncStatus !== 'PENDING') {
      const qty = Number(raw.quantityAvailable ?? raw.quantity_available ?? raw.stock ?? 0);
      await db
        .insert(stock)
        .values({
          id: existingStock[0]?.id ?? Crypto.randomUUID(),
          batchId,
          quantityAvailable: qty,
          lastUpdated: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        })
        .onConflictDoUpdate({
          target: stock.batchId,
          set: {
            quantityAvailable: qty,
            lastUpdated: now,
            updatedAt: now,
            syncStatus: 'SYNCED',
          },
        });
    }
  }

  // Prune stale SYNCED batches in the synced scope that are no longer on the server
  const localBatches = await db.select().from(medBatch);
  const staleBatchIds = localBatches
    .filter((b) => {
      if (b.syncStatus !== 'SYNCED') return false;
      if (!isCustomer && defaultPharmacyId && b.pharmacyId !== defaultPharmacyId) return false;
      return !seenRemoteBatchIds.has(b.id);
    })
    .map((b) => b.id);

  if (staleBatchIds.length > 0) {
    await db
      .delete(stock)
      .where(and(eq(stock.syncStatus, 'SYNCED'), inArray(stock.batchId, staleBatchIds)));
    await db.delete(medBatch).where(inArray(medBatch.id, staleBatchIds));
  }
}

/**
 * Offline-first medicine loader:
 * 1. When online, attempts to pull fresh inventory from `/api/inventory`.
 * 2. Falls back seamlessly to scoped local SQLite when offline or if the backend endpoint
 *    is unavailable, so Trie search always works online and offline.
 */
export async function fetchMedicinesOfflineFirst(
  scope: MedicineScopeOptions = {}
): Promise<MedicineLoadResult> {
  await purgeLegacyDemoCacheOnce();

  const normalizedRole = String(scope.role || 'staff').toLowerCase();
  const isCustomer = normalizedRole.includes('customer');
  const pharmacyId = String(scope.pharmacyId || '').trim();

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && (isCustomer || pharmacyId)) {
    try {
      const res = await apiClient.get('/api/inventory', {
        params: isCustomer ? { scope: 'all' } : { pharmacyId },
        timeout: 4000,
      });
      const rawList = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.inventory)
          ? res.data.inventory
          : Array.isArray(res.data?.medicines)
            ? res.data.medicines
            : Array.isArray(res.data?.data)
              ? res.data.data
              : null;

      if (rawList) {
        await cacheRemoteInventoryToLocal(rawList, pharmacyId, isCustomer);
        const updatedLocal = await getLocalMedicines(scope);
        return {
          medicines: updatedLocal,
          isOnline: true,
          syncedFromServer: true,
          sourceLabel: isCustomer
            ? 'Synced across pharmacies & cached offline'
            : 'Synced for your pharmacy & cached offline',
        };
      }
    } catch {
      // Backend inventory endpoint may be offline or not deployed yet;
      // fall through smoothly to local SQLite catalog.
    }
  }

  const local = await getLocalMedicines(scope);
  return {
    medicines: local,
    isOnline,
    syncedFromServer: false,
    sourceLabel: isCustomer
      ? isOnline
        ? 'Online • All pharmacies (local)'
        : 'Offline • All pharmacies (local)'
      : isOnline
        ? 'Online • Your pharmacy (local)'
        : 'Offline • Your pharmacy (local)',
  };
}
