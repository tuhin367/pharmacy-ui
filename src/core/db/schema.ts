import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

// ============================================================================
// 1. Pharmacy
// Stores the active store identity and contact metadata on device.
// ============================================================================
export const pharmacy = sqliteTable('pharmacy', {
  id: text('id').primaryKey(), // Client UUID v4 or stringified server pharmacy_id
  serverId: integer('server_id'),
  pharmacyName: text('pharmacy_name').notNull(),
  licenseNumber: text('license_number'),
  phone: text('phone').notNull(),
  email: text('email'),
  address: text('address').notNull(),
  latitude: real('latitude'),
  longitude: real('longitude'),
  status: text('status').notNull().default('active'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
});

// ============================================================================
// 2. Meds_Category
// Medicine categories (e.g., Antibiotics, Analgesics, Antipyretics).
// ============================================================================
export const medsCategory = sqliteTable('meds_category', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  categoryName: text('category_name').notNull(),
  description: text('description'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  nameIdx: index('idx_category_name').on(table.categoryName),
  syncIdx: index('idx_category_sync').on(table.syncStatus),
}));

// ============================================================================
// 3. Meds
// Master medicine catalog with generics, dosage form, strength, and barcode.
// ============================================================================
export const meds = sqliteTable('meds', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  categoryId: text('category_id').notNull(),
  brandName: text('brand_name').notNull(),
  genericName: text('generic_name').notNull(),
  strength: text('strength').notNull(), // e.g., "500 mg"
  dosageForm: text('dosage_form').notNull(), // Tablet, capsule, syrup, etc.
  manufacturer: text('manufacturer'),
  barcode: text('barcode'),
  unitsPerPack: integer('units_per_pack'),
  unitType: text('unit_type').notNull(), // Box, bottle, strip, etc.
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  brandIdx: index('idx_meds_brand').on(table.brandName),
  genericIdx: index('idx_meds_generic').on(table.genericName),
  barcodeIdx: index('idx_meds_barcode').on(table.barcode),
  categoryIdx: index('idx_meds_category').on(table.categoryId),
  syncIdx: index('idx_meds_sync').on(table.syncStatus),
}));

// ============================================================================
// 4. Med_Batch
// Batches with manufacturing & expiry dates, cost price, and retail price.
// ============================================================================
export const medBatch = sqliteTable('med_batch', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  pharmacyId: text('pharmacy_id').notNull(),
  medId: text('med_id').notNull(),
  batchNumber: text('batch_number').notNull(),
  manufacturingDate: text('manufacturing_date'), // YYYY-MM-DD
  expiryDate: text('expiry_date').notNull(), // YYYY-MM-DD
  purchasePrice: real('purchase_price').notNull(),
  sellingPrice: real('selling_price').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  medIdx: index('idx_batch_med').on(table.medId),
  expiryIdx: index('idx_batch_expiry').on(table.expiryDate),
  batchNumIdx: index('idx_batch_number').on(table.medId, table.batchNumber),
  syncIdx: index('idx_batch_sync').on(table.syncStatus),
}));

// ============================================================================
// 5. Stock
// Current available quantity per medicine batch. (1:1 with Med_Batch)
// ============================================================================
export const stock = sqliteTable('stock', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  batchId: text('batch_id').notNull().unique(),
  quantityAvailable: integer('quantity_available').notNull().default(0),
  lastUpdated: integer('last_updated').notNull(),
  updatedAt: integer('updated_at').notNull(),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  batchIdx: index('idx_stock_batch').on(table.batchId),
  qtyIdx: index('idx_stock_qty').on(table.quantityAvailable),
  syncIdx: index('idx_stock_sync').on(table.syncStatus),
}));

// ============================================================================
// 6. User
// System users (cashiers, pharmacists, customers, dealers).
// ============================================================================
export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phone: text('phone').notNull(),
  accountStatus: text('account_status').notNull().default('active'), // active, inactive, suspended
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  phoneIdx: index('idx_user_phone').on(table.phone),
  syncIdx: index('idx_user_sync').on(table.syncStatus),
}));

// ============================================================================
// 7. Pharmacy_Worker
// Worker profile linking User to Pharmacy (Owner, manager, employee).
// ============================================================================
export const pharmacyWorker = sqliteTable('pharmacy_worker', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  userId: text('user_id').notNull().unique(),
  pharmacyId: text('pharmacy_id').notNull(),
  designation: text('designation').notNull(), // Owner, manager, employee
  joiningDate: text('joining_date').notNull(),
  employmentStatus: text('employment_status').notNull().default('active'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  userIdx: index('idx_worker_user').on(table.userId),
  pharmacyIdx: index('idx_worker_pharmacy').on(table.pharmacyId),
  syncIdx: index('idx_worker_sync').on(table.syncStatus),
}));

// ============================================================================
// 8. Customer
// Customer profile linked to User (includes cached name/phone for fast search).
// ============================================================================
export const customer = sqliteTable('customer', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  userId: text('user_id').notNull().unique(),
  name: text('name'), // Cached from User for instant offline search
  phone: text('phone'), // Cached from User for instant offline search
  dateOfBirth: text('date_of_birth'),
  defaultAddress: text('default_address'),
  creditBalance: real('credit_balance').notNull().default(0), // Offline ledger balance
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  userIdx: index('idx_customer_user').on(table.userId),
  phoneIdx: index('idx_customer_phone').on(table.phone),
  nameIdx: index('idx_customer_name').on(table.name),
  syncIdx: index('idx_customer_sync').on(table.syncStatus),
}));

// ============================================================================
// 9. Dealer
// Medicine supplier/distributor profiles.
// ============================================================================
export const dealer = sqliteTable('dealer', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  userId: text('user_id').notNull().unique(),
  companyName: text('company_name').notNull(),
  businessAddress: text('business_address').notNull(),
  tradeLicense: text('trade_license'),
  phone: text('phone'), // Cached from User
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  companyIdx: index('idx_dealer_company').on(table.companyName),
  userIdx: index('idx_dealer_user').on(table.userId),
  syncIdx: index('idx_dealer_sync').on(table.syncStatus),
}));

// ============================================================================
// 10. Purchase
// Inward medicine inventory purchase orders from dealers.
// ============================================================================
export const purchase = sqliteTable('purchase', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  pharmacyId: text('pharmacy_id').notNull(),
  dealerId: text('dealer_id').notNull(),
  workerId: text('worker_id').notNull(),
  invoiceNumber: text('invoice_number'),
  purchaseDate: integer('purchase_date').notNull(), // Unix timestamp ms
  totalAmount: real('total_amount').notNull(),
  paymentStatus: text('payment_status').notNull(), // Paid, pending, partial
  notes: text('notes'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  dealerIdx: index('idx_purchase_dealer').on(table.dealerId),
  workerIdx: index('idx_purchase_worker').on(table.workerId),
  dateIdx: index('idx_purchase_date').on(table.purchaseDate),
  syncIdx: index('idx_purchase_sync').on(table.syncStatus),
}));

// ============================================================================
// 11. Purchase_Item
// Item lines for each purchase order.
// ============================================================================
export const purchaseItem = sqliteTable('purchase_item', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  purchaseId: text('purchase_id').notNull(),
  medId: text('med_id').notNull(),
  batchId: text('batch_id'),
  quantity: integer('quantity').notNull(),
  unitPurchasePrice: real('unit_purchase_price').notNull(),
  subtotal: real('subtotal').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  purchaseIdx: index('idx_purchase_item_purchase').on(table.purchaseId),
  medIdx: index('idx_purchase_item_med').on(table.medId),
  syncIdx: index('idx_purchase_item_sync').on(table.syncStatus),
}));

// ============================================================================
// 12. Bill
// Point-of-Sale bills and customer invoices.
// ============================================================================
export const bill = sqliteTable('bill', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  pharmacyId: text('pharmacy_id').notNull(),
  workerId: text('worker_id').notNull(),
  customerId: text('customer_id'), // NULL for walk-in customer
  billNumber: text('bill_number').notNull(),
  billDate: integer('bill_date').notNull(), // Unix timestamp ms
  subtotal: real('subtotal').notNull(),
  discount: real('discount').notNull().default(0),
  totalAmount: real('total_amount').notNull(),
  paymentMethod: text('payment_method'), // Cash, card, mobile banking, etc.
  paymentStatus: text('payment_status').notNull(), // Paid, pending, refunded, etc.
  billStatus: text('bill_status').notNull(), // Completed, cancelled, etc.
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  billNumIdx: index('idx_bill_number').on(table.billNumber),
  customerIdx: index('idx_bill_customer').on(table.customerId),
  workerIdx: index('idx_bill_worker').on(table.workerId),
  dateIdx: index('idx_bill_date').on(table.billDate),
  syncIdx: index('idx_bill_sync').on(table.syncStatus),
}));

// ============================================================================
// 13. Sale_Item
// Item lines for each bill/sale.
// ============================================================================
export const saleItem = sqliteTable('sale_item', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  billId: text('bill_id').notNull(),
  batchId: text('batch_id').notNull(),
  quantity: integer('quantity').notNull(),
  unitSellingPrice: real('unit_selling_price').notNull(),
  subtotal: real('subtotal').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  billIdx: index('idx_sale_item_bill').on(table.billId),
  batchIdx: index('idx_sale_item_batch').on(table.batchId),
  syncIdx: index('idx_sale_item_sync').on(table.syncStatus),
}));

// ============================================================================
// 14. Scan_Item
// AI OCR scanner history and verification records.
// ============================================================================
export const scanItem = sqliteTable('scan_item', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  pharmacyId: text('pharmacy_id').notNull(),
  workerId: text('worker_id').notNull(),
  medId: text('med_id'), // Matched medicine; NULL until identified
  imageReference: text('image_reference'),
  detectedName: text('detected_name'),
  detectedBatchNumber: text('detected_batch_number'),
  detectedExpiryDate: text('detected_expiry_date'),
  detectedManufacturingDate: text('detected_manufacturing_date'),
  detectedBarcode: text('detected_barcode'),
  confidenceScore: real('confidence_score'),
  verificationStatus: text('verification_status').notNull().default('pending'), // Pending, approved, rejected
  scannedAt: integer('scanned_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  statusIdx: index('idx_scan_status').on(table.verificationStatus),
  workerIdx: index('idx_scan_worker').on(table.workerId),
  syncIdx: index('idx_scan_sync').on(table.syncStatus),
}));

// ============================================================================
// 15. Audit_Log
// Action logs for operations on sensitive pharmacy records.
// ============================================================================
export const auditLog = sqliteTable('audit_log', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  userId: text('user_id'),
  actionType: text('action_type').notNull(), // INSERT, UPDATE, DELETE, LOGIN, etc.
  entityName: text('entity_name').notNull(),
  entityId: text('entity_id'),
  oldValue: text('old_value'), // JSON serialized
  newValue: text('new_value'), // JSON serialized
  description: text('description'),
  createdAt: integer('created_at').notNull(),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('PENDING'),
}, (table) => ({
  entityIdx: index('idx_audit_entity').on(table.entityName, table.entityId),
  syncIdx: index('idx_audit_sync').on(table.syncStatus),
}));

// ============================================================================
// 16. Notification
// In-app alerts (expiry alerts, low stock warnings, system notices).
// ============================================================================
export const notification = sqliteTable('notification', {
  id: text('id').primaryKey(),
  serverId: integer('server_id'),
  userId: text('user_id').notNull(),
  pharmacyId: text('pharmacy_id'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  notificationType: text('notification_type').notNull(), // Expiry, low stock, system, etc.
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING', 'FAILED'] })
    .notNull()
    .default('SYNCED'),
}, (table) => ({
  userIdx: index('idx_notif_user').on(table.userId),
  readIdx: index('idx_notif_read').on(table.isRead),
  syncIdx: index('idx_notif_sync').on(table.syncStatus),
}));

// ============================================================================
// 17. Sync_Queue (Offline-First Engine Infrastructure)
// Central queue for transactional FIFO mutation synchronization with NestJS.
// ============================================================================
export const syncQueue = sqliteTable('sync_queue', {
  id: text('id').primaryKey(), // Client UUID v4
  entityType: text('entity_type').notNull(), // 'BILL' | 'PURCHASE' | 'MED_BATCH' | etc.
  entityId: text('entity_id').notNull(),
  action: text('action', { enum: ['INSERT', 'UPDATE', 'DELETE'] }).notNull(),
  payloadJson: text('payload_json').notNull(),
  retryCount: integer('retry_count').notNull().default(0),
  lastError: text('last_error'),
  createdAt: integer('created_at').notNull(),
}, (table) => ({
  createdIdx: index('idx_sync_queue_created').on(table.createdAt),
}));

// ============================================================================
// 18. Sync_Meta (Offline-First Engine Metadata)
// Stores cursors, last synced timestamps, active pharmacy ID, worker ID.
// ============================================================================
export const syncMeta = sqliteTable('sync_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

// ============================================================================
// Legacy Starter Table (Retained for backwards-compatibility during migration)
// ============================================================================
export const items = sqliteTable('items', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  notes: text('notes'),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncStatus: text('sync_status', { enum: ['SYNCED', 'PENDING'] })
    .notNull()
    .default('PENDING'),
});
