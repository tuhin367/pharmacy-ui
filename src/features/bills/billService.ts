import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { bill, saleItem, stock, syncQueue } from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';

export interface BillCartItem {
  medId: string;
  medServerId?: number | null;
  batchId: string;
  batchServerId?: number | null;
  brandName: string;
  batchNumber: string;
  shelfLocation?: string;
  quantity: number;
  unitSellingPrice: number;
  availableStock: number;
}

export interface GenerateBillInput {
  pharmacyId?: string;
  workerId?: string;
  customerId?: string | null;
  customerName?: string;
  items: BillCartItem[];
  discount: number;
  paymentMethod: string;
}

export interface GenerateBillResult {
  success: boolean;
  synced: boolean;
  billId?: string;
  billNumber?: string;
  totalAmount?: number;
  message: string;
}

function toNumericId(value?: string | number | null): number | undefined {
  if (value == null || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function buildGenerateBillPayload(
  input: GenerateBillInput,
  billNumber: string,
  subtotal: number,
  discount: number,
  totalAmount: number
): Record<string, any> {
  const payload: Record<string, any> = {
    bill_number: billNumber,
    subtotal,
    discount,
    total_amount: totalAmount,
    payment_method: input.paymentMethod || 'Cash',
    payment_status: 'Paid',
    bill_status: input.customerName?.trim()
      ? `Completed • ${input.customerName.trim()}`
      : 'Completed',
    items: input.items.map((item) => ({
      med_id: item.medServerId ?? toNumericId(item.medId),
      batch_id: item.batchServerId ?? toNumericId(item.batchId),
      medicine_name: item.brandName,
      batch_number: item.batchNumber,
      quantity: item.quantity,
      unit_selling_price: item.unitSellingPrice,
      subtotal: Number((item.unitSellingPrice * item.quantity).toFixed(2)),
    })),
  };

  const pharmacyNum = toNumericId(input.pharmacyId);
  if (pharmacyNum !== undefined) payload.pharmacy_id = pharmacyNum;

  const workerNum = toNumericId(input.workerId);
  if (workerNum !== undefined) payload.worker_id = workerNum;

  const customerNum = toNumericId(input.customerId);
  if (customerNum !== undefined) payload.customer_id = customerNum;

  if (input.customerName?.trim()) {
    payload.customer_name = input.customerName.trim();
  }

  return payload;
}

async function postBillToBackend(payload: Record<string, any>): Promise<any> {
  try {
    return await apiClient.post('/api/bills/generate', payload, { timeout: 6000 });
  } catch (err: any) {
    if (err?.status === 404) {
      return await apiClient.post('/api/bills', payload, { timeout: 6000 });
    }
    throw err;
  }
}

async function persistBillLocally(
  input: GenerateBillInput,
  billNumber: string,
  subtotal: number,
  discount: number,
  totalAmount: number,
  syncStatus: 'SYNCED' | 'PENDING',
  serverData?: any
): Promise<{ billId: string; saleItemIds: string[] }> {
  const now = Date.now();
  const billId = Crypto.randomUUID();
  const serverBillId =
    serverData?.bill_id != null
      ? Number(serverData.bill_id)
      : serverData?.id != null && !Number.isNaN(Number(serverData.id))
        ? Number(serverData.id)
        : null;

  await db.insert(bill).values({
    id: billId,
    serverId: serverBillId,
    pharmacyId: input.pharmacyId?.trim() || 'LOCAL_PHARMACY',
    workerId: input.workerId?.trim() || 'LOCAL_WORKER',
    customerId: input.customerId || null,
    billNumber: String(serverData?.bill_number ?? billNumber),
    billDate: now,
    subtotal,
    discount,
    totalAmount,
    paymentMethod: input.paymentMethod || 'Cash',
    paymentStatus: 'paid',
    billStatus: input.customerName?.trim()
      ? `Completed • ${input.customerName.trim()}`
      : 'completed',
    updatedAt: now,
    syncStatus,
  });

  const saleItemIds: string[] = [];

  for (const item of input.items) {
    const saleItemId = Crypto.randomUUID();
    saleItemIds.push(saleItemId);
    const lineSubtotal = Number((item.unitSellingPrice * item.quantity).toFixed(2));

    await db.insert(saleItem).values({
      id: saleItemId,
      billId,
      batchId: item.batchId,
      quantity: item.quantity,
      unitSellingPrice: item.unitSellingPrice,
      subtotal: lineSubtotal,
      updatedAt: now,
      syncStatus,
    });

    // Deduct Stock.quantity_available locally
    const existingStock = await db
      .select()
      .from(stock)
      .where(eq(stock.batchId, item.batchId));
    if (existingStock[0]) {
      const nextQty = Math.max(0, existingStock[0].quantityAvailable - item.quantity);
      await db
        .update(stock)
        .set({
          quantityAvailable: nextQty,
          lastUpdated: now,
          updatedAt: now,
          syncStatus,
        })
        .where(eq(stock.batchId, item.batchId));
    }
  }

  return { billId, saleItemIds };
}

/**
 * Generates a multi-item POS bill:
 * - Online: calls `POST /api/bills/generate` (falling back to `/api/bills` if 404),
 *   then writes synced Bill, Sale_Item, and Stock deductions to local SQLite.
 * - Offline / Network Error: writes locally with `PENDING` status and queues
 *   into `syncQueue` for automatic sync via `syncEngine`.
 */
export async function generateBillOfflineFirst(
  input: GenerateBillInput
): Promise<GenerateBillResult> {
  if (!input.items || input.items.length === 0) {
    return {
      success: false,
      synced: false,
      message: 'Please add at least one medicine to generate a bill.',
    };
  }

  const subtotal = Number(
    input.items
      .reduce((sum, item) => sum + item.unitSellingPrice * item.quantity, 0)
      .toFixed(2)
  );
  const discount = Math.max(0, Number(input.discount || 0));
  const totalAmount = Number(Math.max(0, subtotal - discount).toFixed(2));
  const billNumber = `INV-${Date.now().toString().slice(-6)}`;

  const payload = buildGenerateBillPayload(
    input,
    billNumber,
    subtotal,
    discount,
    totalAmount
  );

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline) {
    try {
      const res = await postBillToBackend(payload);
      const serverData = res.data?.data ?? res.data?.bill ?? res.data;
      const { billId } = await persistBillLocally(
        input,
        billNumber,
        subtotal,
        discount,
        totalAmount,
        'SYNCED',
        serverData
      );
      return {
        success: true,
        synced: true,
        billId,
        billNumber: String(serverData?.bill_number ?? billNumber),
        totalAmount,
        message:
          res.data?.message || `Bill ${billNumber} generated and synced with server.`,
      };
    } catch (err: any) {
      if (!err?.isNetworkError) {
        return {
          success: false,
          synced: false,
          message: err.message || 'Validation or billing error from server.',
        };
      }
      // Fall through to offline queueing when network/server is unreachable
    }
  }

  const { billId, saleItemIds } = await persistBillLocally(
    input,
    billNumber,
    subtotal,
    discount,
    totalAmount,
    'PENDING'
  );

  await db.insert(syncQueue).values({
    id: Crypto.randomUUID(),
    entityType: 'BILL',
    entityId: billId,
    action: 'INSERT',
    payloadJson: JSON.stringify({
      payload,
      billId,
      saleItemIds,
      batchIds: input.items.map((i) => i.batchId),
    }),
    retryCount: 0,
    createdAt: Date.now(),
  });

  return {
    success: true,
    synced: false,
    billId,
    billNumber,
    totalAmount,
    message: `Bill ${billNumber} saved offline and queued for automatic sync.`,
  };
}

/**
 * Syncs offline-queued bills to `POST /api/bills/generate`.
 */
export async function syncPendingBills(): Promise<void> {
  const queued = await db
    .select()
    .from(syncQueue)
    .where(eq(syncQueue.entityType, 'BILL'));

  for (const job of queued) {
    try {
      const parsed = JSON.parse(job.payloadJson);
      const { payload, billId, saleItemIds, batchIds } = parsed;
      const res = await postBillToBackend(payload);
      const serverData = res.data?.data ?? res.data?.bill ?? res.data;
      const now = Date.now();

      if (billId) {
        await db
          .update(bill)
          .set({
            serverId:
              serverData?.bill_id != null
                ? Number(serverData.bill_id)
                : serverData?.id != null && !Number.isNaN(Number(serverData.id))
                  ? Number(serverData.id)
                  : undefined,
            syncStatus: 'SYNCED',
            updatedAt: now,
          })
          .where(eq(bill.id, billId));
      }

      if (Array.isArray(saleItemIds)) {
        for (const sid of saleItemIds) {
          await db
            .update(saleItem)
            .set({ syncStatus: 'SYNCED', updatedAt: now })
            .where(eq(saleItem.id, sid));
        }
      }

      if (Array.isArray(batchIds)) {
        for (const bid of batchIds) {
          await db
            .update(stock)
            .set({ syncStatus: 'SYNCED', updatedAt: now })
            .where(eq(stock.batchId, bid));
        }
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
            .update(bill)
            .set({ syncStatus: 'FAILED', updatedAt: Date.now() })
            .where(eq(bill.id, job.entityId));
        }
        await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
      }
    }
  }
}

/**
 * Fetches recent bills for the active pharmacy (online first, local SQLite fallback).
 */
export async function fetchBillsForPharmacy(pharmacyId: string = ''): Promise<any[]> {
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && pharmacyId) {
    try {
      const res = await apiClient.get('/api/bills', {
        params: { limit: 20 },
        timeout: 4000,
      });
      const remoteList = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.bills)
          ? res.data.bills
          : Array.isArray(res.data?.data)
            ? res.data.data
            : null;

      if (remoteList && remoteList.length > 0) {
        const now = Date.now();
        for (const r of remoteList) {
          const id = String(r.id ?? r.bill_id ?? Crypto.randomUUID());
          const existing = await db.select().from(bill).where(eq(bill.id, id));
          if (existing[0]?.syncStatus === 'PENDING') continue;

          await db
            .insert(bill)
            .values({
              id,
              serverId: r.bill_id != null ? Number(r.bill_id) : null,
              pharmacyId: String(r.pharmacy_id ?? r.pharmacyId ?? pharmacyId),
              workerId: String(r.worker_id ?? r.workerId ?? ''),
              customerId: r.customer_id != null ? String(r.customer_id) : null,
              billNumber: String(r.bill_number ?? r.billNumber ?? `INV-${id.slice(0, 6)}`),
              billDate: r.bill_date ? Date.parse(r.bill_date) || now : now,
              subtotal: Number(r.subtotal ?? 0),
              discount: Number(r.discount ?? 0),
              totalAmount: Number(r.total_amount ?? r.totalAmount ?? 0),
              paymentMethod: String(r.payment_method ?? r.paymentMethod ?? 'Cash'),
              paymentStatus: String(r.payment_status ?? r.paymentStatus ?? 'paid'),
              billStatus: String(r.bill_status ?? r.billStatus ?? 'completed'),
              updatedAt: now,
              syncStatus: 'SYNCED',
            })
            .onConflictDoUpdate({
              target: bill.id,
              set: {
                billStatus: String(r.bill_status ?? r.billStatus ?? 'completed'),
                paymentStatus: String(r.payment_status ?? r.paymentStatus ?? 'paid'),
                updatedAt: now,
                syncStatus: 'SYNCED',
              },
            });
        }
      }
    } catch {
      // Fallback smoothly to local SQLite bills
    }
  }

  const localBills = await db.select().from(bill).orderBy(desc(bill.billDate)).limit(20);
  return pharmacyId
    ? localBills.filter((b) => !b.deletedAt && b.pharmacyId === pharmacyId)
    : localBills.filter((b) => !b.deletedAt);
}
