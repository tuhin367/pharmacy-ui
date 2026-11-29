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
  purchase,
  purchaseItem,
  syncQueue,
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
const INVENTORY_EXTRA_META_KEY = 'inventory_extra_meta';

interface InventoryExtraMeta {
  shelfLocation?: string;
  sellingDiscount?: number;
  supplierName?: string;
}

async function loadInventoryExtraMeta(): Promise<Record<string, InventoryExtraMeta>> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, INVENTORY_EXTRA_META_KEY));
    if (rows[0]?.value) {
      return JSON.parse(rows[0].value);
    }
  } catch {
    // Ignore parse error
  }
  return {};
}

async function saveInventoryExtraMeta(
  map: Record<string, InventoryExtraMeta>
): Promise<void> {
  await db
    .insert(syncMeta)
    .values({
      key: INVENTORY_EXTRA_META_KEY,
      value: JSON.stringify(map),
    })
    .onConflictDoUpdate({
      target: syncMeta.key,
      set: { value: JSON.stringify(map) },
    });
}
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
  await db.delete(syncMeta).where(eq(syncMeta.key, INVENTORY_EXTRA_META_KEY));
  await db.delete(syncMeta).where(eq(syncMeta.key, 'shelves_cache_v1'));
  await db.delete(syncMeta).where(eq(syncMeta.key, 'staff_attendance_v1'));
}

/**
 * Updates cached `shelfLocation` metadata on matching local batches when shelves
 * are fetched or saved, keeping Search Medicine & Billing shelves in sync offline.
 */
export async function applyShelfLocationsToLocalBatches(
  pharmacyId: string,
  assignments: Array<{ medicineNames: string[]; shelfLabel: string }>
): Promise<void> {
  const [allMeds, allBatches, extraMap] = await Promise.all([
    db.select().from(meds),
    db.select().from(medBatch),
    loadInventoryExtraMeta(),
  ]);

  const medIdsByLowerName = new Map<string, string[]>();
  for (const m of allMeds) {
    if (m.deletedAt) continue;
    const key = m.brandName.trim().toLowerCase();
    const list = medIdsByLowerName.get(key) || [];
    list.push(m.id);
    medIdsByLowerName.set(key, list);
  }

  let changed = false;
  for (const item of assignments) {
    if (!item.shelfLabel.trim()) continue;
    for (const rawName of item.medicineNames) {
      const medIds = medIdsByLowerName.get(rawName.trim().toLowerCase()) || [];
      for (const medId of medIds) {
        const matchingBatches = allBatches.filter(
          (b) => !b.deletedAt && b.medId === medId && (!pharmacyId || b.pharmacyId === pharmacyId)
        );
        for (const batch of matchingBatches) {
          extraMap[batch.id] = {
            ...extraMap[batch.id],
            shelfLocation: item.shelfLabel.trim(),
          };
          changed = true;
        }
      }
    }
  }

  if (changed) {
    await saveInventoryExtraMeta(extraMap);
  }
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

  const [allMeds, allBatches, allStock, allCats, allPharmacies, sessionPharmacies, extraMeta] =
    await Promise.all([
      db.select().from(meds),
      db.select().from(medBatch),
      db.select().from(stock),
      db.select().from(medsCategory),
      db.select().from(pharmacy),
      getSessionPharmacyMap(),
      loadInventoryExtraMeta(),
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

    const extra = extraMeta[batch.id];
    return {
      id: med.id,
      serverId: med.serverId,
      batchId: batch.id,
      batchServerId: batch.serverId,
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
      sellingDiscount: extra?.sellingDiscount ?? 0,
      purchasePrice: batch.purchasePrice,
      quantityAvailable: st ? st.quantityAvailable : 0,
      shelfLocation: extra?.shelfLocation || 'Not assigned',
      categoryName: cat?.categoryName || 'General',
    };
  });
}

/**
 * Reads medicines strictly from local SQLite cache for the Inventory Update
 * "Medicine name" search input (never calls any remote API).
 * Prefers batches belonging to `pharmacyId` so shelf numbers match the active store,
 * and falls back to any cached `meds` rows without a shelf number.
 */
export async function getSqliteMedicineCacheForInput(
  pharmacyId: string = ''
): Promise<MedicineWithStock[]> {
  await purgeLegacyDemoCacheOnce();

  const [allMeds, allBatches, allStock, allCats, extraMeta] = await Promise.all([
    db.select().from(meds),
    db.select().from(medBatch),
    db.select().from(stock),
    db.select().from(medsCategory),
    loadInventoryExtraMeta(),
  ]);

  const activeMeds = allMeds.filter((m) => !m.deletedAt);
  const catsById = new Map(allCats.map((c) => [c.id, c]));
  const stockByBatchId = new Map(allStock.map((s) => [s.batchId, s]));
  const targetPharmacyId = pharmacyId.trim();

  return activeMeds.map((med) => {
    const pharmacyBatches = allBatches.filter(
      (b) => !b.deletedAt && b.medId === med.id && (!targetPharmacyId || b.pharmacyId === targetPharmacyId)
    );
    const preferredBatch =
      pharmacyBatches.find((b) => {
        const shelf = extraMeta[b.id]?.shelfLocation?.trim();
        return Boolean(shelf && shelf !== 'Not assigned');
      }) || pharmacyBatches[0];

    const extra = preferredBatch ? extraMeta[preferredBatch.id] : undefined;
    const rawShelf = extra?.shelfLocation?.trim() || '';
    const shelfLocation = rawShelf && rawShelf !== 'Not assigned' ? rawShelf : '';
    const st = preferredBatch ? stockByBatchId.get(preferredBatch.id) : undefined;
    const cat = catsById.get(med.categoryId);

    return {
      id: med.id,
      serverId: med.serverId,
      batchId: preferredBatch?.id || `med-${med.id}`,
      pharmacyId: preferredBatch?.pharmacyId || targetPharmacyId,
      brandName: med.brandName,
      genericName: med.genericName,
      strength: med.strength,
      dosageForm: med.dosageForm,
      barcode: med.barcode,
      unitType: med.unitType,
      batchNumber: preferredBatch?.batchNumber || '',
      expiryDate: preferredBatch?.expiryDate || '',
      sellingPrice: preferredBatch?.sellingPrice ?? 0,
      sellingDiscount: extra?.sellingDiscount ?? 0,
      purchasePrice: preferredBatch?.purchasePrice ?? 0,
      quantityAvailable: st ? st.quantityAvailable : 0,
      shelfLocation,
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
          serverId:
            raw.batchServerId ??
            (raw.batch_id != null && !Number.isNaN(Number(raw.batch_id))
              ? Number(raw.batch_id)
              : null),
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
            serverId:
              raw.batchServerId ??
              (raw.batch_id != null && !Number.isNaN(Number(raw.batch_id))
                ? Number(raw.batch_id)
                : existingBatch[0]?.serverId ?? null),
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

export interface UpdateInventoryInput {
  pharmacyId?: string;
  workerId?: string;
  medId?: string;
  medServerId?: number | null;
  medicineName: string;
  genericName?: string;
  strength?: string;
  dosageForm?: string;
  supplierId?: number | null;
  supplierName: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  manufacturingDate?: string;
  purchaseDate: string;
  purchasePrice: number;
  sellingPrice: number;
  sellingDiscount: number;
  shelfLocation?: string;
  invoiceNumber?: string;
  paymentStatus?: string;
  notes?: string;
}

function buildInventoryUpdatePayload(input: UpdateInventoryInput): Record<string, any> {
  const payload: Record<string, any> = {
    medicine_name: input.medicineName.trim(),
    supplier_name: input.supplierName.trim(),
    batch_number: input.batchNumber.trim(),
    quantity: Number(input.quantity),
    expiry_date: input.expiryDate.trim(),
    purchase_date: input.purchaseDate.trim(),
    purchase_price: Number(input.purchasePrice),
    selling_price: Number(input.sellingPrice),
    selling_discount: Number(input.sellingDiscount || 0),
    payment_status: input.paymentStatus?.trim() || 'Paid',
  };

  if (input.pharmacyId && !Number.isNaN(Number(input.pharmacyId))) {
    payload.pharmacy_id = Number(input.pharmacyId);
  }
  if (input.workerId && !Number.isNaN(Number(input.workerId))) {
    payload.worker_id = Number(input.workerId);
  }
  if (input.medServerId != null && !Number.isNaN(Number(input.medServerId))) {
    payload.med_id = Number(input.medServerId);
  } else if (input.medId && !Number.isNaN(Number(input.medId))) {
    payload.med_id = Number(input.medId);
  }
  if (input.supplierId != null && !Number.isNaN(Number(input.supplierId))) {
    payload.supplier_id = Number(input.supplierId);
  }
  if (input.manufacturingDate?.trim()) {
    payload.manufacturing_date = input.manufacturingDate.trim();
  }
  if (input.invoiceNumber?.trim()) {
    payload.invoice_number = input.invoiceNumber.trim();
  }

  const noteParts = [
    input.shelfLocation?.trim() ? `Shelf: ${input.shelfLocation.trim()}` : null,
    input.notes?.trim() || null,
  ].filter(Boolean);
  if (noteParts.length > 0) {
    payload.notes = noteParts.join(' • ');
  }

  return payload;
}

async function persistInventoryUpdateLocally(
  input: UpdateInventoryInput,
  syncStatus: 'SYNCED' | 'PENDING',
  serverData?: any
): Promise<{ medId: string; batchId: string; purchaseId: string }> {
  const now = Date.now();
  const activePharmacyId = input.pharmacyId?.trim() || 'LOCAL_PHARMACY';
  const activeWorkerId = input.workerId?.trim() || 'LOCAL_WORKER';

  // Ensure a category exists
  const existingCats = await db.select().from(medsCategory);
  let categoryId = existingCats[0]?.id;
  if (!categoryId) {
    categoryId = Crypto.randomUUID();
    await db.insert(medsCategory).values({
      id: categoryId,
      categoryName: 'General',
      description: 'General medicine category',
      updatedAt: now,
      syncStatus,
    });
  }

  // Match or create Meds row
  const allMeds = await db.select().from(meds);
  const cleanName = input.medicineName.trim().toLowerCase();
  const existingMed = allMeds.find(
    (m) =>
      !m.deletedAt &&
      ((input.medId && m.id === input.medId) || m.brandName.trim().toLowerCase() === cleanName)
  );

  const serverMedId =
    serverData?.med_id != null
      ? Number(serverData.med_id)
      : input.medServerId ?? existingMed?.serverId ?? null;
  const medId = existingMed?.id || input.medId || Crypto.randomUUID();

  if (existingMed) {
    await db
      .update(meds)
      .set({
        serverId: serverMedId,
        updatedAt: now,
        syncStatus,
      })
      .where(eq(meds.id, medId));
  } else {
    await db.insert(meds).values({
      id: medId,
      serverId: serverMedId,
      categoryId,
      brandName: input.medicineName.trim(),
      genericName: input.genericName?.trim() || input.medicineName.trim(),
      strength: input.strength?.trim() || '',
      dosageForm: input.dosageForm?.trim() || 'Tablet',
      unitType: 'Strip',
      createdAt: now,
      updatedAt: now,
      syncStatus,
    });
  }

  // Upsert Med_Batch matching (pharmacyId, medId, batchNumber)
  const allBatches = await db.select().from(medBatch);
  const cleanBatchNum = input.batchNumber.trim().toLowerCase();
  const existingBatch = allBatches.find(
    (b) =>
      !b.deletedAt &&
      b.pharmacyId === activePharmacyId &&
      b.medId === medId &&
      b.batchNumber.trim().toLowerCase() === cleanBatchNum
  );

  const serverBatchId =
    serverData?.batch_id != null
      ? Number(serverData.batch_id)
      : existingBatch?.serverId ?? null;
  const batchId = existingBatch?.id || Crypto.randomUUID();

  if (existingBatch) {
    await db
      .update(medBatch)
      .set({
        serverId: serverBatchId,
        manufacturingDate: input.manufacturingDate?.trim() || existingBatch.manufacturingDate,
        expiryDate: input.expiryDate.trim(),
        purchasePrice: Number(input.purchasePrice),
        sellingPrice: Number(input.sellingPrice),
        updatedAt: now,
        syncStatus,
      })
      .where(eq(medBatch.id, batchId));
  } else {
    await db.insert(medBatch).values({
      id: batchId,
      serverId: serverBatchId,
      pharmacyId: activePharmacyId,
      medId,
      batchNumber: input.batchNumber.trim(),
      manufacturingDate: input.manufacturingDate?.trim() || null,
      expiryDate: input.expiryDate.trim(),
      purchasePrice: Number(input.purchasePrice),
      sellingPrice: Number(input.sellingPrice),
      createdAt: now,
      updatedAt: now,
      syncStatus,
    });
  }

  // Increment Stock.quantity_available
  const existingStock = await db.select().from(stock).where(eq(stock.batchId, batchId));
  if (existingStock[0]) {
    await db
      .update(stock)
      .set({
        quantityAvailable: existingStock[0].quantityAvailable + Number(input.quantity),
        lastUpdated: now,
        updatedAt: now,
        syncStatus,
      })
      .where(eq(stock.batchId, batchId));
  } else {
    await db.insert(stock).values({
      id: Crypto.randomUUID(),
      batchId,
      quantityAvailable: Number(input.quantity),
      lastUpdated: now,
      updatedAt: now,
      syncStatus,
    });
  }

  // Record Purchase + Purchase_Item locally
  const allDealers = await db.select().from(dealer);
  const matchedDealer = allDealers.find(
    (d) =>
      (input.supplierId != null && d.serverId === input.supplierId) ||
      d.companyName.trim().toLowerCase() === input.supplierName.trim().toLowerCase()
  );
  const dealerId = matchedDealer?.id || (input.supplierId != null ? `sup-${input.supplierId}` : input.supplierName.trim());

  const purchaseId = Crypto.randomUUID();
  const purchaseTs = Date.parse(input.purchaseDate) || now;
  const totalAmount = Number(input.quantity) * Number(input.purchasePrice);

  await db.insert(purchase).values({
    id: purchaseId,
    pharmacyId: activePharmacyId,
    dealerId,
    workerId: activeWorkerId,
    invoiceNumber: input.invoiceNumber?.trim() || `INV-${now.toString().slice(-6)}`,
    purchaseDate: purchaseTs,
    totalAmount,
    paymentStatus: input.paymentStatus?.trim() || 'Paid',
    notes: input.notes?.trim() || null,
    updatedAt: now,
    syncStatus,
  });

  await db.insert(purchaseItem).values({
    id: Crypto.randomUUID(),
    purchaseId,
    medId,
    batchId,
    quantity: Number(input.quantity),
    unitPurchasePrice: Number(input.purchasePrice),
    subtotal: totalAmount,
    updatedAt: now,
    syncStatus,
  });

  // Save shelf location & selling discount metadata locally
  const extraMap = await loadInventoryExtraMeta();
  extraMap[batchId] = {
    shelfLocation: input.shelfLocation?.trim() || extraMap[batchId]?.shelfLocation || 'Not assigned',
    sellingDiscount: Number(input.sellingDiscount || 0),
    supplierName: input.supplierName.trim(),
  };
  await saveInventoryExtraMeta(extraMap);

  return { medId, batchId, purchaseId };
}

/**
 * Updates medicine inventory stock via `POST /api/inventory/update` when online,
 * or saves locally and queues into `syncQueue` when offline / server unreachable.
 */
export async function updateInventoryStock(input: UpdateInventoryInput): Promise<{
  success: boolean;
  synced: boolean;
  message: string;
}> {
  const payload = buildInventoryUpdatePayload(input);
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline) {
    try {
      const res = await apiClient.post('/api/inventory/update', payload, { timeout: 6000 });
      await persistInventoryUpdateLocally(input, 'SYNCED', res.data?.data);
      return {
        success: true,
        synced: true,
        message: res.data?.message || 'Inventory stock updated successfully.',
      };
    } catch (err: any) {
      if (!err?.isNetworkError) {
        return {
          success: false,
          synced: false,
          message: err.message || 'Validation or inventory update error.',
        };
      }
      // Fall through to offline queueing when network/server is unreachable
    }
  }

  const { medId, batchId, purchaseId } = await persistInventoryUpdateLocally(input, 'PENDING');
  await db.insert(syncQueue).values({
    id: Crypto.randomUUID(),
    entityType: 'INVENTORY_UPDATE',
    entityId: batchId,
    action: 'INSERT',
    payloadJson: JSON.stringify({
      payload,
      medId,
      batchId,
      purchaseId,
    }),
    retryCount: 0,
    createdAt: Date.now(),
  });

  return {
    success: true,
    synced: false,
    message: 'Saved offline. Inventory update will sync automatically when internet returns.',
  };
}

/**
 * Pushes offline-queued inventory updates to `POST /api/inventory/update`.
 */
export async function syncPendingInventoryUpdates(): Promise<void> {
  const queued = await db
    .select()
    .from(syncQueue)
    .where(eq(syncQueue.entityType, 'INVENTORY_UPDATE'));

  for (const job of queued) {
    try {
      const parsed = JSON.parse(job.payloadJson);
      const { payload, medId, batchId, purchaseId } = parsed;
      await apiClient.post('/api/inventory/update', payload, { timeout: 6000 });

      const now = Date.now();
      if (medId) {
        await db.update(meds).set({ syncStatus: 'SYNCED', updatedAt: now }).where(eq(meds.id, medId));
      }
      if (batchId) {
        await db
          .update(medBatch)
          .set({ syncStatus: 'SYNCED', updatedAt: now })
          .where(eq(medBatch.id, batchId));
        await db
          .update(stock)
          .set({ syncStatus: 'SYNCED', updatedAt: now })
          .where(eq(stock.batchId, batchId));
      }
      if (purchaseId) {
        await db
          .update(purchase)
          .set({ syncStatus: 'SYNCED', updatedAt: now })
          .where(eq(purchase.id, purchaseId));
        await db
          .update(purchaseItem)
          .set({ syncStatus: 'SYNCED', updatedAt: now })
          .where(eq(purchaseItem.purchaseId, purchaseId));
      }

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
        if (job.entityId) {
          await db
            .update(medBatch)
            .set({ syncStatus: 'FAILED', updatedAt: Date.now() })
            .where(eq(medBatch.id, job.entityId));
        }
        await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
      }
    }
  }
}
