import NetInfo from '@react-native-community/netinfo';
import { db } from '@/core/db/client';
import {
  bill,
  medBatch,
  meds,
  medsCategory,
  saleItem,
  stock,
} from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';

export type ReportType = 'monthly-sales' | 'stock' | 'demanding' | 'expiry';
export type ReportPreset =
  | 'this_month'
  | 'last_month'
  | 'last_90_days'
  | 'all_time'
  | 'next_90_days'
  | 'all_batches';

export interface MonthlySalesBillRow {
  id: string;
  billNumber: string;
  billDate: number;
  paymentMethod: string;
  billStatus: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  itemCount: number;
}

export interface MonthlySalesReportData {
  startDate: string;
  endDate: string;
  totalRevenue: number;
  totalDiscount: number;
  totalBills: number;
  averageBillValue: number;
  paymentBreakdown: Array<{ method: string; amount: number; count: number }>;
  bills: MonthlySalesBillRow[];
  fromServer: boolean;
}

export interface StockReportRow {
  id: string;
  batchId: string;
  brandName: string;
  genericName: string;
  strength: string;
  categoryName: string;
  batchNumber: string;
  expiryDate: string;
  quantityAvailable: number;
  purchasePrice: number;
  sellingPrice: number;
  costValue: number;
  retailValue: number;
  stockStatus: string;
  updatedDate: string;
}

export interface StockReportData {
  startDate: string;
  endDate: string;
  totalSkus: number;
  totalUnits: number;
  totalCostValue: number;
  totalRetailValue: number;
  outOfStockCount: number;
  lowStockCount: number;
  items: StockReportRow[];
  fromServer: boolean;
}

export interface DemandingMedicineRow {
  medId: string;
  brandName: string;
  genericName: string;
  strength: string;
  currentQty: number;
  previousQty: number;
  currentRevenue: number;
  previousRevenue: number;
  changeUnits: number;
  growthPercent: number | null;
  trendBadge: 'New Demand' | 'Rising' | 'Declining' | 'Steady' | string;
  remainingStock: number;
}

export interface DemandingMedicineReportData {
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  totalCurrentUnits: number;
  totalPreviousUnits: number;
  items: DemandingMedicineRow[];
  fromServer: boolean;
}

export interface ExpiryReportRow {
  batchId: string;
  medId: string;
  brandName: string;
  genericName: string;
  strength: string;
  batchNumber: string;
  expiryDate: string;
  quantityAvailable: number;
  atRiskValue: number;
  status: 'Expired' | 'Expiring Soon' | 'Upcoming';
  daysRemaining: number;
}

export interface ExpiryReportData {
  startDate: string;
  endDate: string;
  expiredCount: number;
  expiringSoonCount: number;
  totalBatches: number;
  atRiskValue: number;
  items: ExpiryReportRow[];
  fromServer: boolean;
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultReportDateRange(type: ReportType): {
  startDate: string;
  endDate: string;
  preset: ReportPreset;
} {
  const now = new Date();
  if (type === 'expiry') {
    const end = new Date(now);
    end.setDate(end.getDate() + 90);
    return {
      startDate: formatIsoDate(now),
      endDate: formatIsoDate(end),
      preset: 'next_90_days',
    };
  }

  if (type === 'stock') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      startDate: formatIsoDate(start),
      endDate: formatIsoDate(now),
      preset: 'this_month',
    };
  }

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    startDate: formatIsoDate(monthStart),
    endDate: formatIsoDate(now),
    preset: 'this_month',
  };
}

function parseStartTimestamp(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00`).getTime();
}

function parseEndTimestamp(isoDate: string): number {
  return new Date(`${isoDate}T23:59:59.999`).getTime();
}

function getPreviousPeriodRange(startDate: string, endDate: string): {
  prevStartDate: string;
  prevEndDate: string;
} {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);

  if (start.getDate() === 1) {
    const prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1);
    const prevEnd = new Date(start.getFullYear(), start.getMonth(), 0);
    return {
      prevStartDate: formatIsoDate(prevStart),
      prevEndDate: formatIsoDate(prevEnd),
    };
  }

  const spanDays = Math.max(
    1,
    Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
  );
  const prevEnd = new Date(start);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (spanDays - 1));
  return {
    prevStartDate: formatIsoDate(prevStart),
    prevEndDate: formatIsoDate(prevEnd),
  };
}

async function tryFetchRemoteReport(
  endpoints: string[],
  params: Record<string, any>
): Promise<any | null> {
  try {
    const net = await NetInfo.fetch();
    const isOnline = Boolean(net.isConnected && net.isInternetReachable !== false);
    if (!isOnline) return null;

    for (const endpoint of endpoints) {
      try {
        const res = await apiClient.get(endpoint, { params, timeout: 4500 });
        return res.data?.data ?? res.data ?? null;
      } catch (err: any) {
        if (err?.status === 404) {
          continue;
        }
        return null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 1. Monthly Sales Report — `GET /api/reports/sales`
 * Supports `start_date`, `end_date`, `preset` (`this_month`, `last_month`, `last_90_days`, `all_time`).
 */
export async function getMonthlySalesReport(
  pharmacyId: string,
  startDate: string,
  endDate: string,
  preset?: ReportPreset
): Promise<MonthlySalesReportData> {
  const params: Record<string, any> = {
    start_date: startDate,
    end_date: endDate,
  };
  if (preset) params.preset = preset;

  const remote = await tryFetchRemoteReport(['/api/reports/sales'], params);

  if (remote && (remote.summary || Array.isArray(remote.invoices) || Array.isArray(remote.bills))) {
    const summary = remote.summary ?? remote;
    const rawInvoices = Array.isArray(remote.invoices)
      ? remote.invoices
      : Array.isArray(remote.bills)
        ? remote.bills
        : [];
    const rawBreakdown = Array.isArray(remote.payment_method_breakdown)
      ? remote.payment_method_breakdown
      : Array.isArray(remote.paymentBreakdown)
        ? remote.paymentBreakdown
        : [];

    const totalBills = Number(
      summary.total_invoices ?? summary.totalBills ?? rawInvoices.length
    );
    const totalRevenue = Number(
      summary.total_sales ?? summary.totalRevenue ?? summary.total_revenue ?? 0
    );
    const totalDiscount = Number(
      summary.total_discount ?? summary.totalDiscount ?? 0
    );
    const avgBillValue = Number(
      summary.avg_bill_value ??
        summary.averageBillValue ??
        (totalBills > 0 ? totalRevenue / totalBills : 0)
    );

    return {
      startDate: String(remote.start_date ?? startDate),
      endDate: String(remote.end_date ?? endDate),
      totalRevenue,
      totalDiscount,
      totalBills,
      averageBillValue: avgBillValue,
      paymentBreakdown: rawBreakdown.map((pm: any) => ({
        method: String(pm.payment_method ?? pm.method ?? 'Cash'),
        amount: Number(pm.total_amount ?? pm.amount ?? pm.total ?? 0),
        count: Number(pm.invoice_count ?? pm.count ?? pm.bills ?? 0),
      })),
      bills: rawInvoices.map((b: any) => ({
        id: String(b.id ?? b.bill_id ?? b.billNumber ?? Math.random()),
        billNumber: String(b.bill_number ?? b.billNumber ?? ''),
        billDate:
          typeof b.billDate === 'number'
            ? b.billDate
            : Date.parse(b.bill_date ?? b.created_at ?? '') || Date.now(),
        paymentMethod: String(b.payment_method ?? b.paymentMethod ?? 'Cash'),
        billStatus: String(b.bill_status ?? b.billStatus ?? 'Completed'),
        subtotal: Number(b.subtotal ?? 0),
        discount: Number(b.discount ?? 0),
        totalAmount: Number(b.total_amount ?? b.totalAmount ?? 0),
        itemCount: Number(b.item_count ?? b.itemCount ?? b.items_count ?? 0),
      })),
      fromServer: true,
    };
  }

  // Offline / Local SQLite Fallback
  const startTs = parseStartTimestamp(startDate);
  const endTs = parseEndTimestamp(endDate);

  const [allBills, allSaleItems] = await Promise.all([
    db.select().from(bill),
    db.select().from(saleItem),
  ]);

  const saleItemCountByBill = new Map<string, number>();
  for (const si of allSaleItems) {
    if (si.deletedAt) continue;
    saleItemCountByBill.set(
      si.billId,
      (saleItemCountByBill.get(si.billId) || 0) + Number(si.quantity || 0)
    );
  }

  const matchingBills = allBills
    .filter((b) => {
      if (b.deletedAt) return false;
      if (pharmacyId && b.pharmacyId !== pharmacyId) return false;
      if (String(b.billStatus || '').toLowerCase() === 'cancelled') return false;
      return b.billDate >= startTs && b.billDate <= endTs;
    })
    .sort((a, b) => b.billDate - a.billDate);

  let totalRevenue = 0;
  let totalDiscount = 0;
  const paymentMap = new Map<string, { amount: number; count: number }>();

  const rows: MonthlySalesBillRow[] = matchingBills.map((b) => {
    const total = Number(b.totalAmount || 0);
    const discount = Number(b.discount || 0);
    const method = b.paymentMethod || 'Cash';
    totalRevenue += total;
    totalDiscount += discount;

    const prev = paymentMap.get(method) || { amount: 0, count: 0 };
    paymentMap.set(method, {
      amount: prev.amount + total,
      count: prev.count + 1,
    });

    return {
      id: b.id,
      billNumber: b.billNumber,
      billDate: b.billDate,
      paymentMethod: method,
      billStatus: b.billStatus,
      subtotal: Number(b.subtotal || 0),
      discount,
      totalAmount: total,
      itemCount: saleItemCountByBill.get(b.id) || 0,
    };
  });

  const paymentBreakdown = Array.from(paymentMap.entries()).map(([method, val]) => ({
    method,
    amount: val.amount,
    count: val.count,
  }));

  return {
    startDate,
    endDate,
    totalRevenue,
    totalDiscount,
    totalBills: rows.length,
    averageBillValue: rows.length > 0 ? totalRevenue / rows.length : 0,
    paymentBreakdown,
    bills: rows,
    fromServer: false,
  };
}

/**
 * 2. Stock Report — `GET /api/reports/stock`
 * Supports `start_date`, `end_date`, `preset`, `low_stock_threshold` (default 5).
 */
export async function getStockReport(
  pharmacyId: string,
  startDate: string,
  endDate: string,
  preset?: ReportPreset
): Promise<StockReportData> {
  const params: Record<string, any> = {
    start_date: startDate,
    end_date: endDate,
    low_stock_threshold: 5,
  };
  if (preset) params.preset = preset;

  const remote = await tryFetchRemoteReport(['/api/reports/stock'], params);

  if (remote && (remote.summary || Array.isArray(remote.batches) || Array.isArray(remote.items))) {
    const summary = remote.summary ?? remote;
    const rawBatches = Array.isArray(remote.batches)
      ? remote.batches
      : Array.isArray(remote.items)
        ? remote.items
        : [];

    const mappedItems: StockReportRow[] = rawBatches.map((b: any, idx: number) => {
      const qty = Number(
        b.quantity_available ?? b.quantityAvailable ?? b.quantity ?? b.stock ?? 0
      );
      const purchasePrice = Number(b.purchase_price ?? b.purchasePrice ?? 0);
      const sellingPrice = Number(b.selling_price ?? b.sellingPrice ?? 0);
      return {
        id: String(b.med_id ?? b.medId ?? b.id ?? idx),
        batchId: String(b.batch_id ?? b.batchId ?? b.id ?? `batch-${idx}`),
        brandName: String(b.brand_name ?? b.brandName ?? b.medicine_name ?? 'Medicine'),
        genericName: String(b.generic_name ?? b.genericName ?? ''),
        strength: String(b.strength ?? ''),
        categoryName: String(b.category_name ?? b.categoryName ?? b.category ?? 'General'),
        batchNumber: String(b.batch_number ?? b.batchNumber ?? ''),
        expiryDate: String(b.expiry_date ?? b.expiryDate ?? ''),
        quantityAvailable: qty,
        purchasePrice,
        sellingPrice,
        costValue: Number(b.cost_value ?? b.costValue ?? qty * purchasePrice),
        retailValue: Number(b.retail_value ?? b.retailValue ?? qty * sellingPrice),
        stockStatus: String(
          b.stock_status ??
            b.stockStatus ??
            (qty <= 0 ? 'Out of Stock' : qty <= 5 ? 'Low Stock' : 'In Stock')
        ),
        updatedDate: String(
          b.updated_date ??
            b.updatedDate ??
            (b.last_updated ? String(b.last_updated).slice(0, 10) : endDate)
        ),
      };
    });

    return {
      startDate: String(remote.start_date ?? startDate),
      endDate: String(remote.end_date ?? endDate),
      totalSkus: Number(summary.total_skus ?? summary.totalSkus ?? mappedItems.length),
      totalUnits: Number(summary.total_units ?? summary.totalUnits ?? 0),
      totalCostValue: Number(summary.total_cost_value ?? summary.totalCostValue ?? 0),
      totalRetailValue: Number(summary.total_retail_value ?? summary.totalRetailValue ?? 0),
      outOfStockCount: Number(summary.out_of_stock_count ?? summary.outOfStockCount ?? 0),
      lowStockCount: Number(summary.low_stock_count ?? summary.lowStockCount ?? 0),
      items: mappedItems,
      fromServer: true,
    };
  }

  // Offline / Local SQLite Fallback
  const startTs = parseStartTimestamp(startDate);
  const endTs = parseEndTimestamp(endDate);

  const [allMeds, allBatches, allStock, allCats] = await Promise.all([
    db.select().from(meds),
    db.select().from(medBatch),
    db.select().from(stock),
    db.select().from(medsCategory),
  ]);

  const medsById = new Map(allMeds.filter((m) => !m.deletedAt).map((m) => [m.id, m]));
  const stockByBatchId = new Map(allStock.map((s) => [s.batchId, s]));
  const catsById = new Map(allCats.map((c) => [c.id, c]));

  const items: StockReportRow[] = [];
  let totalUnits = 0;
  let totalCostValue = 0;
  let totalRetailValue = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;

  for (const batch of allBatches) {
    if (batch.deletedAt) continue;
    if (pharmacyId && batch.pharmacyId !== pharmacyId) continue;
    const med = medsById.get(batch.medId);
    if (!med) continue;

    const st = stockByBatchId.get(batch.id);
    const activityTs = st?.lastUpdated ?? batch.updatedAt ?? batch.createdAt;
    if (activityTs < startTs || activityTs > endTs) continue;

    const qty = st ? st.quantityAvailable : 0;
    const cost = qty * Number(batch.purchasePrice || 0);
    const retail = qty * Number(batch.sellingPrice || 0);

    totalUnits += qty;
    totalCostValue += cost;
    totalRetailValue += retail;
    if (qty <= 0) outOfStockCount += 1;
    else if (qty <= 5) lowStockCount += 1;

    items.push({
      id: med.id,
      batchId: batch.id,
      brandName: med.brandName,
      genericName: med.genericName,
      strength: med.strength,
      categoryName: catsById.get(med.categoryId)?.categoryName || 'General',
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      quantityAvailable: qty,
      purchasePrice: batch.purchasePrice,
      sellingPrice: batch.sellingPrice,
      costValue: cost,
      retailValue: retail,
      stockStatus: qty <= 0 ? 'Out of Stock' : qty <= 5 ? 'Low Stock' : 'In Stock',
      updatedDate: formatIsoDate(new Date(activityTs)),
    });
  }

  items.sort((a, b) => a.quantityAvailable - b.quantityAvailable);

  return {
    startDate,
    endDate,
    totalSkus: items.length,
    totalUnits,
    totalCostValue,
    totalRetailValue,
    outOfStockCount,
    lowStockCount,
    items,
    fromServer: false,
  };
}

/**
 * 3. Demanding Medicine Report — `GET /api/reports/demanding-medicines` (alias `/api/reports/demanding`)
 * Compares `current_period` against `previous_period` and returns ranked `medicines[]`.
 */
export async function getDemandingMedicineReport(
  pharmacyId: string,
  startDate: string,
  endDate: string,
  preset?: ReportPreset
): Promise<DemandingMedicineReportData> {
  const fallbackPrev = getPreviousPeriodRange(startDate, endDate);
  const params: Record<string, any> = {
    start_date: startDate,
    end_date: endDate,
    limit: 50,
  };
  if (preset) params.preset = preset;

  const remote = await tryFetchRemoteReport(
    ['/api/reports/demanding-medicines', '/api/reports/demanding'],
    params
  );

  if (remote && (Array.isArray(remote.medicines) || Array.isArray(remote.items))) {
    const rawMeds = Array.isArray(remote.medicines) ? remote.medicines : remote.items;
    const currentPeriod = remote.current_period ?? {};
    const prevPeriod = remote.previous_period ?? {};

    let totalCurrentUnits = 0;
    let totalPreviousUnits = 0;

    const mappedItems: DemandingMedicineRow[] = rawMeds.map((m: any, idx: number) => {
      const curQty = Number(m.current_sold_units ?? m.currentQty ?? 0);
      const prevQty = Number(m.previous_sold_units ?? m.previousQty ?? 0);
      const changeUnits = Number(m.change_units ?? curQty - prevQty);
      const changePct =
        m.change_percentage !== undefined
          ? m.change_percentage === null
            ? null
            : Number(m.change_percentage)
          : prevQty > 0
            ? Math.round(((curQty - prevQty) / prevQty) * 100)
            : null;
      const trendBadge = String(
        m.trend_badge ??
          (prevQty === 0 && curQty > 0
            ? 'New Demand'
            : changeUnits > 0
              ? 'Rising'
              : changeUnits < 0
                ? 'Declining'
                : 'Steady')
      );

      totalCurrentUnits += curQty;
      totalPreviousUnits += prevQty;

      return {
        medId: String(m.med_id ?? m.medId ?? m.id ?? idx),
        brandName: String(m.brand_name ?? m.brandName ?? m.medicine_name ?? 'Medicine'),
        genericName: String(m.generic_name ?? m.genericName ?? ''),
        strength: String(m.strength ?? ''),
        currentQty: curQty,
        previousQty: prevQty,
        currentRevenue: Number(m.current_revenue ?? m.currentRevenue ?? 0),
        previousRevenue: Number(m.previous_revenue ?? m.previousRevenue ?? 0),
        changeUnits,
        growthPercent: changePct,
        trendBadge,
        remainingStock: Number(m.stock_left ?? m.remainingStock ?? 0),
      };
    });

    const summary = remote.summary ?? {};
    return {
      startDate: String(currentPeriod.start_date ?? startDate),
      endDate: String(currentPeriod.end_date ?? endDate),
      prevStartDate: String(prevPeriod.start_date ?? fallbackPrev.prevStartDate),
      prevEndDate: String(prevPeriod.end_date ?? fallbackPrev.prevEndDate),
      totalCurrentUnits: Number(summary.total_current_units ?? totalCurrentUnits),
      totalPreviousUnits: Number(summary.total_previous_units ?? totalPreviousUnits),
      items: mappedItems,
      fromServer: true,
    };
  }

  // Offline / Local SQLite Fallback
  const { prevStartDate, prevEndDate } = fallbackPrev;
  const curStartTs = parseStartTimestamp(startDate);
  const curEndTs = parseEndTimestamp(endDate);
  const prevStartTs = parseStartTimestamp(prevStartDate);
  const prevEndTs = parseEndTimestamp(prevEndDate);

  const [allBills, allSaleItems, allBatches, allMeds, allStock] = await Promise.all([
    db.select().from(bill),
    db.select().from(saleItem),
    db.select().from(medBatch),
    db.select().from(meds),
    db.select().from(stock),
  ]);

  const billsById = new Map(
    allBills
      .filter((b) => {
        if (b.deletedAt) return false;
        if (pharmacyId && b.pharmacyId !== pharmacyId) return false;
        return String(b.billStatus || '').toLowerCase() !== 'cancelled';
      })
      .map((b) => [b.id, b])
  );
  const batchesById = new Map(allBatches.map((b) => [b.id, b]));
  const medsById = new Map(allMeds.filter((m) => !m.deletedAt).map((m) => [m.id, m]));

  const remainingStockByMedId = new Map<string, number>();
  const stockByBatchId = new Map(allStock.map((s) => [s.batchId, s.quantityAvailable]));
  for (const batch of allBatches) {
    if (batch.deletedAt) continue;
    if (pharmacyId && batch.pharmacyId !== pharmacyId) continue;
    const qty = stockByBatchId.get(batch.id) || 0;
    remainingStockByMedId.set(
      batch.medId,
      (remainingStockByMedId.get(batch.medId) || 0) + qty
    );
  }

  const aggMap = new Map<
    string,
    {
      currentQty: number;
      previousQty: number;
      currentRevenue: number;
      previousRevenue: number;
    }
  >();

  let totalCurrentUnits = 0;
  let totalPreviousUnits = 0;

  for (const si of allSaleItems) {
    if (si.deletedAt) continue;
    const parentBill = billsById.get(si.billId);
    if (!parentBill) continue;
    const batch = batchesById.get(si.batchId);
    if (!batch) continue;

    const inCurrent = parentBill.billDate >= curStartTs && parentBill.billDate <= curEndTs;
    const inPrevious = parentBill.billDate >= prevStartTs && parentBill.billDate <= prevEndTs;
    if (!inCurrent && !inPrevious) continue;

    const existing = aggMap.get(batch.medId) || {
      currentQty: 0,
      previousQty: 0,
      currentRevenue: 0,
      previousRevenue: 0,
    };

    const qty = Number(si.quantity || 0);
    const rev = Number(si.subtotal || 0);

    if (inCurrent) {
      existing.currentQty += qty;
      existing.currentRevenue += rev;
      totalCurrentUnits += qty;
    }
    if (inPrevious) {
      existing.previousQty += qty;
      existing.previousRevenue += rev;
      totalPreviousUnits += qty;
    }

    aggMap.set(batch.medId, existing);
  }

  const items: DemandingMedicineRow[] = [];
  for (const [medId, stats] of aggMap.entries()) {
    const med = medsById.get(medId);
    if (!med) continue;
    const changeUnits = stats.currentQty - stats.previousQty;
    const growthPercent =
      stats.previousQty > 0
        ? Math.round((changeUnits / stats.previousQty) * 100)
        : null;
    const trendBadge =
      stats.previousQty === 0 && stats.currentQty > 0
        ? 'New Demand'
        : changeUnits > 0
          ? 'Rising'
          : changeUnits < 0
            ? 'Declining'
            : 'Steady';

    items.push({
      medId,
      brandName: med.brandName,
      genericName: med.genericName,
      strength: med.strength,
      currentQty: stats.currentQty,
      previousQty: stats.previousQty,
      currentRevenue: stats.currentRevenue,
      previousRevenue: stats.previousRevenue,
      changeUnits,
      growthPercent,
      trendBadge,
      remainingStock: remainingStockByMedId.get(medId) || 0,
    });
  }

  items.sort((a, b) => {
    if (b.currentQty !== a.currentQty) return b.currentQty - a.currentQty;
    return b.previousQty - a.previousQty;
  });

  return {
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    totalCurrentUnits,
    totalPreviousUnits,
    items,
    fromServer: false,
  };
}

/**
 * 4. Expire Products Report — `GET /api/reports/expiring` (alias `/api/reports/expired`)
 * Supports `start_date`, `end_date`, `preset` (`next_90_days`, `this_month`, `last_month`, `all_batches`), `include_zero_stock`.
 */
export async function getExpiryReport(
  pharmacyId: string,
  startDate: string,
  endDate: string,
  preset?: ReportPreset
): Promise<ExpiryReportData> {
  const params: Record<string, any> = {
    start_date: startDate,
    end_date: endDate,
    include_zero_stock: true,
  };
  if (preset) params.preset = preset;

  const remote = await tryFetchRemoteReport(
    ['/api/reports/expiring', '/api/reports/expired'],
    params
  );

  if (remote && (remote.summary || Array.isArray(remote.batches) || Array.isArray(remote.items))) {
    const summary = remote.summary ?? remote;
    const rawBatches = Array.isArray(remote.batches)
      ? remote.batches
      : Array.isArray(remote.items)
        ? remote.items
        : [];

    const mappedItems: ExpiryReportRow[] = rawBatches.map((b: any, idx: number) => {
      const daysRemaining = Number(b.days_left ?? b.daysRemaining ?? 0);
      const rawStatus = String(b.status_label ?? b.status ?? '').trim();
      const status: ExpiryReportRow['status'] =
        rawStatus === 'Expired' || daysRemaining < 0
          ? 'Expired'
          : rawStatus === 'Expiring Soon' || daysRemaining <= 30
            ? 'Expiring Soon'
            : 'Upcoming';

      return {
        batchId: String(b.batch_id ?? b.batchId ?? b.id ?? `exp-${idx}`),
        medId: String(b.med_id ?? b.medId ?? idx),
        brandName: String(b.brand_name ?? b.brandName ?? b.medicine_name ?? 'Medicine'),
        genericName: String(b.generic_name ?? b.genericName ?? ''),
        strength: String(b.strength ?? ''),
        batchNumber: String(b.batch_number ?? b.batchNumber ?? ''),
        expiryDate: String(b.expiry_date ?? b.expiryDate ?? '').slice(0, 10),
        quantityAvailable: Number(
          b.quantity_available ?? b.quantityAvailable ?? b.quantity ?? 0
        ),
        atRiskValue: Number(b.at_risk_cost ?? b.atRiskValue ?? 0),
        status,
        daysRemaining,
      };
    });

    return {
      startDate: String(remote.start_date ?? startDate),
      endDate: String(remote.end_date ?? endDate),
      expiredCount: Number(
        summary.already_expired_count ?? summary.expiredCount ?? 0
      ),
      expiringSoonCount: Number(
        summary.expiring_within_30d_count ?? summary.expiringSoonCount ?? 0
      ),
      totalBatches: Number(
        summary.at_risk_batch_count ?? summary.totalBatches ?? mappedItems.length
      ),
      atRiskValue: Number(
        summary.at_risk_stock_cost ?? summary.atRiskValue ?? 0
      ),
      items: mappedItems,
      fromServer: true,
    };
  }

  // Offline / Local SQLite Fallback
  const [allMeds, allBatches, allStock] = await Promise.all([
    db.select().from(meds),
    db.select().from(medBatch),
    db.select().from(stock),
  ]);

  const medsById = new Map(allMeds.filter((m) => !m.deletedAt).map((m) => [m.id, m]));
  const stockByBatchId = new Map(allStock.map((s) => [s.batchId, s.quantityAvailable]));

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();

  const items: ExpiryReportRow[] = [];
  let expiredCount = 0;
  let expiringSoonCount = 0;
  let atRiskValue = 0;

  for (const batch of allBatches) {
    if (batch.deletedAt) continue;
    if (pharmacyId && batch.pharmacyId !== pharmacyId) continue;
    if (!batch.expiryDate) continue;

    const expClean = batch.expiryDate.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expClean)) continue;
    if (expClean < startDate || expClean > endDate) continue;

    const med = medsById.get(batch.medId);
    if (!med) continue;

    const qty = stockByBatchId.get(batch.id) || 0;
    const expMs = new Date(`${expClean}T00:00:00`).getTime();
    const daysRemaining = Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));

    let status: ExpiryReportRow['status'] = 'Upcoming';
    if (daysRemaining < 0) {
      status = 'Expired';
      expiredCount += 1;
    } else if (daysRemaining <= 30) {
      status = 'Expiring Soon';
      expiringSoonCount += 1;
    }

    const batchRisk = qty * Number(batch.purchasePrice || 0);
    atRiskValue += batchRisk;

    items.push({
      batchId: batch.id,
      medId: med.id,
      brandName: med.brandName,
      genericName: med.genericName,
      strength: med.strength,
      batchNumber: batch.batchNumber,
      expiryDate: expClean,
      quantityAvailable: qty,
      atRiskValue: batchRisk,
      status,
      daysRemaining,
    });
  }

  items.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  return {
    startDate,
    endDate,
    expiredCount,
    expiringSoonCount,
    totalBatches: items.length,
    atRiskValue,
    items,
    fromServer: false,
  };
}
