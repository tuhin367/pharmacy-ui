import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { dealer, syncMeta, syncQueue, user } from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';

export interface SupplierRecord {
  id: string;
  supplierId: number | null;
  userId: string;
  pharmacyId?: string;
  supplierName: string;
  companyName: string;
  tradeLicense: string;
  businessAddress: string;
  percentage: number;
  isVerified: boolean;
  phone: string;
  email: string;
  accountStatus: string;
  syncStatus: 'SYNCED' | 'PENDING' | 'FAILED';
  lastError?: string;
  updatedAt: number;
}

export interface CreateSupplierInput {
  name: string;
  company_name: string;
  drug_licence: string;
  physical_location: string;
  percentage: number;
  is_verified: boolean;
  phone: string;
  email: string;
}

interface SupplierExtraMeta {
  pharmacyId?: string;
  percentage: number;
  isVerified: boolean;
  email: string;
  accountStatus: string;
  supplierName: string;
  lastError?: string;
}

const SUPPLIERS_EXTRA_META_KEY = 'suppliers_extra_meta';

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
  return 'DEFAULT_PHARMACY';
}

async function loadExtraMetaMap(): Promise<Record<string, SupplierExtraMeta>> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, SUPPLIERS_EXTRA_META_KEY));
    if (rows[0]?.value) {
      return JSON.parse(rows[0].value);
    }
  } catch {
    // Ignore parse errors
  }
  return {};
}

async function saveExtraMetaMap(map: Record<string, SupplierExtraMeta>): Promise<void> {
  await db
    .insert(syncMeta)
    .values({
      key: SUPPLIERS_EXTRA_META_KEY,
      value: JSON.stringify(map),
    })
    .onConflictDoUpdate({
      target: syncMeta.key,
      set: { value: JSON.stringify(map) },
    });
}

export function mapApiSupplierToRecord(raw: any, pharmacyId?: string): SupplierRecord {
  const now = Date.now();
  const numericId =
    raw.supplier_id != null
      ? Number(raw.supplier_id)
      : raw.id != null && !Number.isNaN(Number(raw.id))
        ? Number(raw.id)
        : null;

  return {
    id: numericId != null ? `sup-${numericId}` : String(raw.id || Crypto.randomUUID()),
    supplierId: numericId,
    userId: String(raw.user_id ?? raw.userId ?? `user-${numericId ?? now}`),
    pharmacyId,
    supplierName: String(raw.supplier_name ?? raw.name ?? raw.full_name ?? 'Supplier'),
    companyName: String(raw.company_name ?? raw.companyName ?? ''),
    tradeLicense: String(raw.trade_license ?? raw.drug_licence ?? raw.tradeLicense ?? ''),
    businessAddress: String(raw.business_address ?? raw.physical_location ?? raw.businessAddress ?? ''),
    percentage: Number(raw.percentage ?? 0),
    isVerified: Boolean(raw.is_verified ?? raw.isVerified ?? false),
    phone: String(raw.phone ?? ''),
    email: String(raw.email ?? ''),
    accountStatus: String(raw.account_status ?? raw.accountStatus ?? 'Active'),
    syncStatus: 'SYNCED',
    updatedAt: now,
  };
}

export async function saveSupplierToLocal(record: SupplierRecord): Promise<void> {
  const now = record.updatedAt || Date.now();
  const activePharmacyId = record.pharmacyId || (await getActivePharmacyId());

  await db
    .insert(user)
    .values({
      id: record.userId,
      serverId: !Number.isNaN(Number(record.userId)) ? Number(record.userId) : null,
      fullName: record.supplierName,
      email: record.email || null,
      phone: record.phone,
      accountStatus: record.accountStatus || 'Active',
      createdAt: now,
      updatedAt: now,
      syncStatus: record.syncStatus,
    })
    .onConflictDoUpdate({
      target: user.id,
      set: {
        fullName: record.supplierName,
        email: record.email || null,
        phone: record.phone,
        accountStatus: record.accountStatus || 'Active',
        updatedAt: now,
        syncStatus: record.syncStatus,
      },
    });

  await db
    .insert(dealer)
    .values({
      id: record.id,
      serverId: record.supplierId,
      userId: record.userId,
      companyName: record.companyName,
      businessAddress: record.businessAddress,
      tradeLicense: record.tradeLicense || null,
      phone: record.phone,
      updatedAt: now,
      syncStatus: record.syncStatus,
    })
    .onConflictDoUpdate({
      target: dealer.id,
      set: {
        serverId: record.supplierId,
        companyName: record.companyName,
        businessAddress: record.businessAddress,
        tradeLicense: record.tradeLicense || null,
        phone: record.phone,
        updatedAt: now,
        syncStatus: record.syncStatus,
      },
    });

  const extraMap = await loadExtraMetaMap();
  extraMap[record.id] = {
    pharmacyId: activePharmacyId,
    percentage: record.percentage,
    isVerified: record.isVerified,
    email: record.email,
    accountStatus: record.accountStatus,
    supplierName: record.supplierName,
    lastError: record.lastError,
  };
  await saveExtraMetaMap(extraMap);
}

export async function getLocalSuppliers(pharmacyId?: string): Promise<SupplierRecord[]> {
  const activePharmacyId = pharmacyId || (await getActivePharmacyId());
  const [dealers, users, extraMap] = await Promise.all([
    db.select().from(dealer),
    db.select().from(user),
    loadExtraMetaMap(),
  ]);

  return dealers
    .filter((d) => {
      if (d.deletedAt) return false;
      const extra = extraMap[d.id];
      return !extra?.pharmacyId || extra.pharmacyId === activePharmacyId;
    })
    .map((d) => {
      const u = users.find((usr) => usr.id === d.userId);
      const extra = extraMap[d.id];
      return {
        id: d.id,
        supplierId: d.serverId ?? null,
        userId: d.userId,
        pharmacyId: extra?.pharmacyId,
        supplierName: extra?.supplierName || u?.fullName || d.companyName,
        companyName: d.companyName,
        tradeLicense: d.tradeLicense || '',
        businessAddress: d.businessAddress,
        percentage: extra?.percentage ?? 0,
        isVerified: extra?.isVerified ?? false,
        phone: d.phone || u?.phone || '',
        email: extra?.email || u?.email || '',
        accountStatus: extra?.accountStatus || u?.accountStatus || 'Active',
        syncStatus: d.syncStatus,
        lastError: extra?.lastError,
        updatedAt: d.updatedAt,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function fetchSuppliersForPharmacy(): Promise<{
  suppliers: SupplierRecord[];
  fromServer: boolean;
  isOffline: boolean;
  errorMessage?: string;
}> {
  const activePharmacyId = await getActivePharmacyId();
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline) {
    try {
      // Push any offline-queued suppliers first so server list includes them
      await syncPendingSuppliers();

      const res = await apiClient.get('/api/suppliers', { timeout: 5000 });
      const rawList = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.suppliers)
          ? res.data.suppliers
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];

      for (const item of rawList) {
        const mapped = mapApiSupplierToRecord(item, activePharmacyId);
        await saveSupplierToLocal(mapped);
      }

      const merged = await getLocalSuppliers(activePharmacyId);
      return { suppliers: merged, fromServer: true, isOffline: false };
    } catch (err: any) {
      const local = await getLocalSuppliers(activePharmacyId);
      return {
        suppliers: local,
        fromServer: false,
        isOffline: Boolean(err?.isNetworkError),
        errorMessage: err.message,
      };
    }
  }

  const local = await getLocalSuppliers(activePharmacyId);
  return { suppliers: local, fromServer: false, isOffline: true };
}

export async function fetchSupplierDetails(supplierId: number): Promise<SupplierRecord | null> {
  try {
    const activePharmacyId = await getActivePharmacyId();
    const res = await apiClient.get(`/api/suppliers/${supplierId}`, { timeout: 5000 });
    const rawSupplier = res.data?.supplier || res.data;
    if (!rawSupplier) return null;
    const mapped = mapApiSupplierToRecord(rawSupplier, activePharmacyId);
    await saveSupplierToLocal(mapped);
    return mapped;
  } catch {
    return null;
  }
}

export async function createSupplier(input: CreateSupplierInput): Promise<{
  success: boolean;
  synced: boolean;
  supplier?: SupplierRecord;
  message?: string;
}> {
  const activePharmacyId = await getActivePharmacyId();
  const payload: CreateSupplierInput = {
    name: input.name.trim(),
    company_name: input.company_name.trim(),
    drug_licence: input.drug_licence.trim(),
    physical_location: input.physical_location.trim(),
    percentage: Number(input.percentage),
    is_verified: Boolean(input.is_verified),
    phone: input.phone.trim(),
    email: input.email.trim(),
  };

  // Prevent duplicate offline entries with identical phone/email/license
  const existingLocal = await getLocalSuppliers(activePharmacyId);
  const dup = existingLocal.find(
    (s) =>
      s.phone.toLowerCase() === payload.phone.toLowerCase() ||
      (s.email && s.email.toLowerCase() === payload.email.toLowerCase()) ||
      (s.tradeLicense && s.tradeLicense.toLowerCase() === payload.drug_licence.toLowerCase())
  );
  if (dup) {
    return {
      success: false,
      synced: false,
      message: 'A supplier with this phone, email, or drug licence already exists in this pharmacy.',
    };
  }

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline) {
    try {
      const res = await apiClient.post('/api/suppliers', payload, { timeout: 6000 });
      const rawSupplier = res.data?.supplier || res.data;
      const mapped = mapApiSupplierToRecord(
        rawSupplier || { ...payload, supplier_id: null },
        activePharmacyId
      );
      await saveSupplierToLocal(mapped);
      return {
        success: true,
        synced: true,
        supplier: mapped,
        message: res.data?.message || 'Supplier added successfully.',
      };
    } catch (err: any) {
      if (!err?.isNetworkError) {
        return {
          success: false,
          synced: false,
          message: err.message || 'Validation or duplicate error while adding supplier.',
        };
      }
      // Fall through to offline queueing when server is unreachable
    }
  }

  // Offline queue fallback
  const now = Date.now();
  const localId = Crypto.randomUUID();
  const localUserId = Crypto.randomUUID();

  const localRecord: SupplierRecord = {
    id: localId,
    supplierId: null,
    userId: localUserId,
    pharmacyId: activePharmacyId,
    supplierName: payload.name,
    companyName: payload.company_name,
    tradeLicense: payload.drug_licence,
    businessAddress: payload.physical_location,
    percentage: payload.percentage,
    isVerified: payload.is_verified,
    phone: payload.phone,
    email: payload.email,
    accountStatus: 'Pending Sync',
    syncStatus: 'PENDING',
    updatedAt: now,
  };

  await saveSupplierToLocal(localRecord);

  await db.insert(syncQueue).values({
    id: Crypto.randomUUID(),
    entityType: 'SUPPLIER',
    entityId: localId,
    action: 'INSERT',
    payloadJson: JSON.stringify({ ...payload, _pharmacyId: activePharmacyId }),
    retryCount: 0,
    createdAt: now,
  });

  return {
    success: true,
    synced: false,
    supplier: localRecord,
    message: 'Saved offline. Supplier will sync automatically when internet returns.',
  };
}

export async function deleteLocalSupplier(localId: string, userId?: string): Promise<void> {
  await db.delete(syncQueue).where(eq(syncQueue.entityId, localId));
  await db.delete(dealer).where(eq(dealer.id, localId));
  if (userId && Number.isNaN(Number(userId))) {
    await db.delete(user).where(eq(user.id, userId));
  }
  const extraMap = await loadExtraMetaMap();
  if (extraMap[localId]) {
    delete extraMap[localId];
    await saveExtraMetaMap(extraMap);
  }
}

export async function syncPendingSuppliers(): Promise<void> {
  const queued = await db
    .select()
    .from(syncQueue)
    .where(eq(syncQueue.entityType, 'SUPPLIER'));

  for (const job of queued) {
    try {
      const parsed = JSON.parse(job.payloadJson);
      const { _pharmacyId, ...payload } = parsed;
      const res = await apiClient.post('/api/suppliers', payload, { timeout: 6000 });
      const rawSupplier = res.data?.supplier || res.data;

      // Remove temporary offline rows & meta before storing server-linked row
      const existingDealer = await db.select().from(dealer).where(eq(dealer.id, job.entityId));
      const oldUserId = existingDealer[0]?.userId;
      await deleteLocalSupplier(job.entityId, oldUserId);

      if (rawSupplier) {
        const mapped = mapApiSupplierToRecord(
          rawSupplier,
          _pharmacyId || (await getActivePharmacyId())
        );
        await saveSupplierToLocal(mapped);
      } else {
        await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
      }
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
        // Server rejected permanently (e.g. 400 validation or 409 duplicate) -> mark FAILED & dequeue
        const errMsg = err.message || 'Server rejected supplier data';
        await db
          .update(dealer)
          .set({ syncStatus: 'FAILED', updatedAt: Date.now() })
          .where(eq(dealer.id, job.entityId));

        const extraMap = await loadExtraMetaMap();
        if (extraMap[job.entityId]) {
          extraMap[job.entityId].lastError = errMsg;
          extraMap[job.entityId].accountStatus = 'Sync Failed';
          await saveExtraMetaMap(extraMap);
        }
        await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
      }
    }
  }
}
