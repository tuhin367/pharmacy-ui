import { useState, useEffect, useCallback } from 'react';
import * as Crypto from 'expo-crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import {
  meds,
  medBatch,
  stock,
  medsCategory,
  bill,
  saleItem,
  pharmacyWorker,
  user,
  dealer,
  pharmacy,
} from '@/core/db/schema';
import { seedDemoMedicinesIfEmpty } from '@/core/db/seedDemoData';
import { apiClient } from '@/core/api/apiClient';
import { MedicineWithStock, StaffMemberItem } from '../types';

const SHELF_MAP: Record<string, string> = {
  'Napa Extra': 'Rack A • Shelf 1 • Bin 03',
  'Seclo 20': 'Rack B • Shelf 2 • Bin 01',
  'Moxaclav 625': 'Rack C (Antibiotics) • Shelf 3',
  'Fexo 120': 'Rack A • Shelf 4 • Bin 08',
  Alatrol: 'Rack A • Shelf 2 • Bin 05',
};

export function usePharmacyData(pharmacyId: string = 'STORE-DEMO-01', workerId: string = 'WORKER-01') {
  const [medicineList, setMedicineList] = useState<MedicineWithStock[]>([]);
  const [recentBills, setRecentBills] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<StaffMemberItem[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [pharmacies, setPharmacies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshData = useCallback(async () => {
    try {
      setLoading(true);
      await seedDemoMedicinesIfEmpty(pharmacyId);

      const [allMeds, allBatches, allStock, allCats, allBills, allWorkers, allUsers, allDealers, allPharmacies] =
        await Promise.all([
          db.select().from(meds),
          db.select().from(medBatch),
          db.select().from(stock),
          db.select().from(medsCategory),
          db.select().from(bill).orderBy(desc(bill.billDate)).limit(20),
          db.select().from(pharmacyWorker),
          db.select().from(user),
          db.select().from(dealer),
          db.select().from(pharmacy),
        ]);

      const mergedMeds: MedicineWithStock[] = allMeds.map((m, idx) => {
        const batch = allBatches.find((b) => b.medId === m.id) || {
          id: `default-${idx}`,
          batchNumber: `BAT-${1000 + idx}`,
          expiryDate: '2027-12-31',
          sellingPrice: 12.0,
        };
        const st = allStock.find((s) => s.batchId === batch.id);
        const cat = allCats.find((c) => c.id === m.categoryId);

        return {
          id: m.id,
          batchId: batch.id,
          brandName: m.brandName,
          genericName: m.genericName,
          strength: m.strength,
          dosageForm: m.dosageForm,
          barcode: m.barcode,
          unitType: m.unitType,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate,
          sellingPrice: batch.sellingPrice,
          quantityAvailable: st ? st.quantityAvailable : 0,
          shelfLocation: SHELF_MAP[m.brandName] || `Rack ${(idx % 4) + 1} • Shelf ${(idx % 3) + 1}`,
          categoryName: cat?.categoryName || 'General',
        };
      });

      // Seed demo staff rows locally if none exist so Owner can manage Staff -> Manager
      let workersToShow = allWorkers;
      if (workersToShow.length === 0) {
        const now = Date.now();
        const demoStaffSeed = [
          { name: 'Ariful Islam', phone: '01711223344', designation: 'Staff' },
          { name: 'Nusrat Jahan', phone: '01822334455', designation: 'Staff' },
          { name: 'Kamrul Hasan', phone: '01933445566', designation: 'Manager' },
        ];
        for (const s of demoStaffSeed) {
          const uId = Crypto.randomUUID();
          const wId = Crypto.randomUUID();
          await db.insert(user).values({
            id: uId,
            fullName: s.name,
            phone: s.phone,
            accountStatus: 'active',
            createdAt: now,
            updatedAt: now,
            syncStatus: 'SYNCED',
          });
          await db.insert(pharmacyWorker).values({
            id: wId,
            userId: uId,
            pharmacyId,
            designation: s.designation,
            joiningDate: new Date().toISOString().split('T')[0],
            employmentStatus: 'active',
            updatedAt: now,
            syncStatus: 'SYNCED',
          });
        }
        const [refreshedWorkers, refreshedUsers] = await Promise.all([
          db.select().from(pharmacyWorker),
          db.select().from(user),
        ]);
        workersToShow = refreshedWorkers;
        allUsers.splice(0, allUsers.length, ...refreshedUsers);
      }

      const mergedStaff: StaffMemberItem[] = workersToShow.map((w) => {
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

      setMedicineList(mergedMeds);
      setRecentBills(allBills);
      setStaffList(mergedStaff);
      setCategories(allCats);
      setSuppliers(allDealers);
      setPharmacies(allPharmacies);
    } catch (err) {
      console.error('Error loading pharmacy data:', err);
    } finally {
      setLoading(false);
    }
  }, [pharmacyId]);

  useEffect(() => {
    refreshData();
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

  return {
    medicineList,
    recentBills,
    staffList,
    categories,
    suppliers,
    pharmacies,
    loading,
    refreshData,
    createPosBill,
    addManualMedicine,
    updateWorkerDesignation,
  };
}
