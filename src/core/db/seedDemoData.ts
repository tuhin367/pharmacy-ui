import * as Crypto from 'expo-crypto';
import { db } from './client';
import { meds, medBatch, stock, medsCategory } from './schema';

export async function seedDemoMedicinesIfEmpty(pharmacyId: string = 'STORE-DEMO-01') {
  try {
    const existingMeds = await db.select().from(meds);
    if (existingMeds.length > 0) {
      return; // Already seeded
    }

    const now = Date.now();

    // 1. Categories
    const catGeneral = Crypto.randomUUID();
    const catAntibiotic = Crypto.randomUUID();
    const catGastric = Crypto.randomUUID();

    await db.insert(medsCategory).values([
      {
        id: catGeneral,
        categoryName: 'Analgesics & Antipyretics',
        description: 'Pain relief and fever reducers',
        updatedAt: now,
        syncStatus: 'SYNCED',
      },
      {
        id: catAntibiotic,
        categoryName: 'Antibiotics',
        description: 'Broad-spectrum antibacterial agents',
        updatedAt: now,
        syncStatus: 'SYNCED',
      },
      {
        id: catGastric,
        categoryName: 'Gastrointestinal & Antiulcerants',
        description: 'Proton pump inhibitors and antacids',
        updatedAt: now,
        syncStatus: 'SYNCED',
      },
    ]);

    // 2. Demo Medicines with Physical Locations
    const demoCatalog = [
      {
        brandName: 'Napa Extra',
        genericName: 'Paracetamol + Caffeine',
        strength: '500 mg + 65 mg',
        dosageForm: 'Tablet',
        categoryId: catGeneral,
        manufacturer: 'Beximco Pharmaceuticals',
        barcode: '8901234567890',
        unitType: 'Strip (10 tabs)',
        unitsPerPack: 10,
        batchNumber: 'NE-2026-B1',
        shelfLocation: 'Rack A • Shelf 1 • Box 3',
        purchasePrice: 20.0,
        sellingPrice: 25.0,
        stockQty: 85,
        expiryDate: '2027-12-31',
      },
      {
        brandName: 'Seclo 20',
        genericName: 'Omeprazole',
        strength: '20 mg',
        dosageForm: 'Capsule',
        categoryId: catGastric,
        manufacturer: 'Square Pharmaceuticals',
        barcode: '8901234567891',
        unitType: 'Box (100 caps)',
        unitsPerPack: 100,
        batchNumber: 'SC-2026-X4',
        shelfLocation: 'Rack B • Shelf 2 • Box 1',
        purchasePrice: 420.0,
        sellingPrice: 500.0,
        stockQty: 24,
        expiryDate: '2027-08-15',
      },
      {
        brandName: 'Moxaclav 625',
        genericName: 'Amoxicillin + Clavulanic Acid',
        strength: '625 mg',
        dosageForm: 'Tablet',
        categoryId: catAntibiotic,
        manufacturer: 'Incepta Pharma',
        barcode: '8901234567892',
        unitType: 'Box (18 tabs)',
        unitsPerPack: 18,
        batchNumber: 'MX-2026-A9',
        shelfLocation: 'Rack C (Antibiotics) • Shelf 3',
        purchasePrice: 380.0,
        sellingPrice: 450.0,
        stockQty: 12,
        expiryDate: '2026-12-20', // Near expiry (< 1 month / critical)
      },
      {
        brandName: 'Fexo 120',
        genericName: 'Fexofenadine HCl',
        strength: '120 mg',
        dosageForm: 'Tablet',
        categoryId: catGeneral,
        manufacturer: 'Square Pharmaceuticals',
        barcode: '8901234567893',
        unitType: 'Strip (10 tabs)',
        unitsPerPack: 10,
        batchNumber: 'FX-2026-L2',
        shelfLocation: 'Rack A • Shelf 4 • Box 8',
        purchasePrice: 70.0,
        sellingPrice: 85.0,
        stockQty: 6, // Low stock alert
        expiryDate: '2028-03-30',
      },
      {
        brandName: 'Alatrol',
        genericName: 'Cetirizine Hydrochloride',
        strength: '10 mg',
        dosageForm: 'Tablet',
        categoryId: catGeneral,
        manufacturer: 'Square Pharmaceuticals',
        barcode: '8901234567894',
        unitType: 'Box (100 tabs)',
        unitsPerPack: 100,
        batchNumber: 'AL-2026-K7',
        shelfLocation: 'Rack A • Shelf 2 • Box 5',
        purchasePrice: 250.0,
        sellingPrice: 300.0,
        stockQty: 40,
        expiryDate: '2027-10-10',
      },
    ];

    for (const item of demoCatalog) {
      const medId = Crypto.randomUUID();
      const batchId = Crypto.randomUUID();
      const stockId = Crypto.randomUUID();

      await db.insert(meds).values({
        id: medId,
        categoryId: item.categoryId,
        brandName: item.brandName,
        genericName: item.genericName,
        strength: item.strength,
        dosageForm: item.dosageForm,
        manufacturer: item.manufacturer,
        barcode: item.barcode,
        unitsPerPack: item.unitsPerPack,
        unitType: item.unitType,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'SYNCED',
      });

      await db.insert(medBatch).values({
        id: batchId,
        pharmacyId,
        medId,
        batchNumber: item.batchNumber,
        manufacturingDate: '2025-01-01',
        expiryDate: item.expiryDate,
        purchasePrice: item.purchasePrice,
        sellingPrice: item.sellingPrice,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'SYNCED',
      });

      await db.insert(stock).values({
        id: stockId,
        batchId,
        quantityAvailable: item.stockQty,
        lastUpdated: now,
        updatedAt: now,
        syncStatus: 'SYNCED',
      });
    }

    console.log('[Seeder] Demo medicines, batches, and stock seeded successfully');
  } catch (err) {
    console.error('[Seeder] Failed to seed demo data:', err);
  }
}
