import { useState, useEffect, useCallback } from 'react';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import {
  meds,
  medBatch,
  stock,
  bill,
  saleItem,
  pharmacyWorker,
  user,
  dealer,
  pharmacy,
  medsCategory,
} from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';
import {
  clearLocalCacheData,
  fetchMedicinesOfflineFirst,
  getLocalMedicines,
} from '@/features/medicines/medicineService';
import { fetchBillsForPharmacy } from '@/features/bills/billService';
import { DashboardRole, MedicineWithStock, StaffMemberItem } from '../types';

export function usePharmacyData(
  pharmacyId: string = '',
  workerId: string = '',
  role: DashboardRole = 'staff'
) {
  const [medicineList, setMedicineList] = useState<MedicineWithStock[]>([]);
  const [medicineSourceLabel, setMedicineSourceLabel] = useState<string>(
    role === 'customer' ? 'All pharmacies (local)' : 'Your pharmacy (local)'
  );
  const [recentBills, setRecentBills] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberItem[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [pharmacies, setPharmacies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshData = useCallback(async () => {
    try {
      setLoading(true);
      // 1. Load scoped local SQLite medicines immediately so offline & online search is instant
      const localMeds = await getLocalMedicines({ role, pharmacyId });
      setMedicineList(localMeds);

      const [allCats, allBills, allWorkers, allUsers, allDealers, allPharmacies] =
        await Promise.all([
          db.select().from(medsCategory),
          db.select().from(bill).orderBy(desc(bill.billDate)).limit(20),
          db.select().from(pharmacyWorker),
          db.select().from(user),
          db.select().from(dealer),
          db.select().from(pharmacy),
        ]);

      const scopedWorkers =
        role === 'customer' || !pharmacyId
          ? allWorkers.filter((w) => !w.deletedAt)
          : allWorkers.filter((w) => !w.deletedAt && w.pharmacyId === pharmacyId);

      const mergedStaff: StaffMemberItem[] = scopedWorkers.map((w) => {
        const u = allUsers.find((usr) => usr.id === w.userId);
        return {
          id: w.id,
          userId: w.userId,
          fullName: u?.fullName || 'Counter Staff',
          phone: u?.phone || 'N/A',
          designation: w.designation,
          employmentStatus: w.employmentStatus,
          joiningDate: w.joiningDate,
        };
      });

      const scopedBills =
        role === 'customer' || !pharmacyId
          ? allBills
          : allBills.filter((b) => b.pharmacyId === pharmacyId);

      setRecentBills(scopedBills);
      setStaffList(mergedStaff);
      setCategories(allCats);
      setSuppliers(allDealers);
      setPharmacies(allPharmacies);

      // 2. If online, sync remote inventory & bills in background without blocking local results
      const [syncResult, remoteBills] = await Promise.all([
        fetchMedicinesOfflineFirst({ role, pharmacyId }),
        role === 'customer' ? Promise.resolve(scopedBills) : fetchBillsForPharmacy(pharmacyId),
      ]);
      setMedicineList(syncResult.medicines);
      setMedicineSourceLabel(syncResult.sourceLabel);
      if (role !== 'customer') {
        setRecentBills(remoteBills);
      }
    } catch (err) {
      console.error('Error loading pharmacy data:', err);
    } finally {
      setLoading(false);
    }
  }, [pharmacyId, role]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Re-sync medicines automatically when device regains connectivity
  useEffect(() => {
    let wasOffline = false;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      if (online && wasOffline) {
        refreshData();
      }
      wasOffline = !online;
    });
    return () => unsubscribe();
  }, [refreshData]);

  const createPosBill = async (
    med: MedicineWithStock,
    qty: number,
    paymentMethod: string,
    customerName?: string
  ) => {
    const now = Date.now();
    const newBillId = Crypto.randomUUID();
    const newSaleItemId = Crypto.randomUUID();
    const billNumber = `INV-${Date.now().toString().slice(-6)}`;
    const subtotal = med.sellingPrice * qty;

    await db.insert(bill).values({
      id: newBillId,
      pharmacyId,
      workerId,
      customerId: null,
      billNumber,
      billDate: now,
      subtotal,
      discount: 0,
      totalAmount: subtotal,
      paymentMethod,
      paymentStatus: 'paid',
      billStatus: customerName ? `Completed • ${customerName}` : 'completed',
      updatedAt: now,
      syncStatus: 'PENDING',
    });

    await db.insert(saleItem).values({
      id: newSaleItemId,
      billId: newBillId,
      batchId: med.batchId,
      quantity: qty,
      unitSellingPrice: med.sellingPrice,
      subtotal,
      updatedAt: now,
      syncStatus: 'PENDING',
    });

    const newQty = Math.max(0, med.quantityAvailable - qty);
    await db
      .update(stock)
      .set({
        quantityAvailable: newQty,
        lastUpdated: now,
        updatedAt: now,
        syncStatus: 'PENDING',
      })
      .where(eq(stock.batchId, med.batchId));

    await refreshData();
    return { billNumber, totalAmount: subtotal };
  };

  const addManualMedicine = async (input: {
    brandName: string;
    genericName: string;
    strength: string;
    dosageForm: string;
    batchNumber: string;
    expiryDate: string;
    sellingPrice: number;
    quantity: number;
  }) => {
    const now = Date.now();
    const medId = Crypto.randomUUID();
    const batchId = Crypto.randomUUID();
    const stockId = Crypto.randomUUID();
    const catId = categories[0]?.id || 'general';

    await db.insert(meds).values({
      id: medId,
      categoryId: catId,
      brandName: input.brandName.trim(),
      genericName: input.genericName.trim() || 'Generic',
      strength: input.strength.trim() || '500 mg',
      dosageForm: input.dosageForm.trim() || 'Tablet',
      unitType: 'Strip',
      createdAt: now,
      updatedAt: now,
      syncStatus: 'PENDING',
    });

    await db.insert(medBatch).values({
      id: batchId,
      pharmacyId,
      medId,
      batchNumber: input.batchNumber.trim() || `BAT-${now.toString().slice(-4)}`,
      expiryDate: input.expiryDate.trim() || '2028-12-31',
      purchasePrice: Math.max(1, input.sellingPrice * 0.8),
      sellingPrice: input.sellingPrice,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'PENDING',
    });

    await db.insert(stock).values({
      id: stockId,
      batchId,
      quantityAvailable: input.quantity,
      lastUpdated: now,
      updatedAt: now,
      syncStatus: 'PENDING',
    });

    await refreshData();
  };

  const updateWorkerDesignation = async (
    workerRowId: string,
    newDesignation: 'Staff' | 'Manager'
  ): Promise<{ syncedToServer: boolean }> => {
    const now = Date.now();

    // 1. Update local SQLite immediately
    await db
      .update(pharmacyWorker)
      .set({
        designation: newDesignation,
        updatedAt: now,
        syncStatus: 'PENDING',
      })
      .where(eq(pharmacyWorker.id, workerRowId));

    // 2. Try syncing designation change to backend if online & endpoint available
    let syncedToServer = false;
    try {
      await apiClient.patch(`/api/workers/${workerRowId}/designation`, {
        designation: newDesignation.toLowerCase(),
      });
      await db
        .update(pharmacyWorker)
        .set({ syncStatus: 'SYNCED' })
        .where(eq(pharmacyWorker.id, workerRowId));
      syncedToServer = true;
    } catch {
      // Kept as PENDING in local SQLite if offline or endpoint differs
    }

    await refreshData();
    return { syncedToServer };
  };

  const clearCachedData = useCallback(async () => {
    await clearLocalCacheData();
    await refreshData();
  }, [refreshData]);

  return {
    medicineList,
    medicineSourceLabel,
    recentBills,
    staffList,
    categories,
    suppliers,
    pharmacies,
    loading,
    refreshData,
    clearCachedData,
    createPosBill,
    addManualMedicine,
    updateWorkerDesignation,
  };
}
