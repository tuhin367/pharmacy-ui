CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`user_id` text,
	`action_type` text NOT NULL,
	`entity_name` text NOT NULL,
	`entity_id` text,
	`old_value` text,
	`new_value` text,
	`description` text,
	`created_at` integer NOT NULL,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_log` (`entity_name`,`entity_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_sync` ON `audit_log` (`sync_status`);--> statement-breakpoint
CREATE TABLE `bill` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`pharmacy_id` text NOT NULL,
	`worker_id` text NOT NULL,
	`customer_id` text,
	`bill_number` text NOT NULL,
	`bill_date` integer NOT NULL,
	`subtotal` real NOT NULL,
	`discount` real DEFAULT 0 NOT NULL,
	`total_amount` real NOT NULL,
	`payment_method` text,
	`payment_status` text NOT NULL,
	`bill_status` text NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_bill_number` ON `bill` (`bill_number`);--> statement-breakpoint
CREATE INDEX `idx_bill_customer` ON `bill` (`customer_id`);--> statement-breakpoint
CREATE INDEX `idx_bill_worker` ON `bill` (`worker_id`);--> statement-breakpoint
CREATE INDEX `idx_bill_date` ON `bill` (`bill_date`);--> statement-breakpoint
CREATE INDEX `idx_bill_sync` ON `bill` (`sync_status`);--> statement-breakpoint
CREATE TABLE `customer` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`user_id` text NOT NULL,
	`name` text,
	`phone` text,
	`date_of_birth` text,
	`default_address` text,
	`credit_balance` real DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customer_user_id_unique` ON `customer` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_customer_user` ON `customer` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_customer_phone` ON `customer` (`phone`);--> statement-breakpoint
CREATE INDEX `idx_customer_name` ON `customer` (`name`);--> statement-breakpoint
CREATE INDEX `idx_customer_sync` ON `customer` (`sync_status`);--> statement-breakpoint
CREATE TABLE `dealer` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`user_id` text NOT NULL,
	`company_name` text NOT NULL,
	`business_address` text NOT NULL,
	`trade_license` text,
	`phone` text,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dealer_user_id_unique` ON `dealer` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_dealer_company` ON `dealer` (`company_name`);--> statement-breakpoint
CREATE INDEX `idx_dealer_user` ON `dealer` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_dealer_sync` ON `dealer` (`sync_status`);--> statement-breakpoint
CREATE TABLE `med_batch` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`pharmacy_id` text NOT NULL,
	`med_id` text NOT NULL,
	`batch_number` text NOT NULL,
	`manufacturing_date` text,
	`expiry_date` text NOT NULL,
	`purchase_price` real NOT NULL,
	`selling_price` real NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_batch_med` ON `med_batch` (`med_id`);--> statement-breakpoint
CREATE INDEX `idx_batch_expiry` ON `med_batch` (`expiry_date`);--> statement-breakpoint
CREATE INDEX `idx_batch_number` ON `med_batch` (`med_id`,`batch_number`);--> statement-breakpoint
CREATE INDEX `idx_batch_sync` ON `med_batch` (`sync_status`);--> statement-breakpoint
CREATE TABLE `meds` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`category_id` text NOT NULL,
	`brand_name` text NOT NULL,
	`generic_name` text NOT NULL,
	`strength` text NOT NULL,
	`dosage_form` text NOT NULL,
	`manufacturer` text,
	`barcode` text,
	`units_per_pack` integer,
	`unit_type` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_meds_brand` ON `meds` (`brand_name`);--> statement-breakpoint
CREATE INDEX `idx_meds_generic` ON `meds` (`generic_name`);--> statement-breakpoint
CREATE INDEX `idx_meds_barcode` ON `meds` (`barcode`);--> statement-breakpoint
CREATE INDEX `idx_meds_category` ON `meds` (`category_id`);--> statement-breakpoint
CREATE INDEX `idx_meds_sync` ON `meds` (`sync_status`);--> statement-breakpoint
CREATE TABLE `meds_category` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`category_name` text NOT NULL,
	`description` text,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_category_name` ON `meds_category` (`category_name`);--> statement-breakpoint
CREATE INDEX `idx_category_sync` ON `meds_category` (`sync_status`);--> statement-breakpoint
CREATE TABLE `notification` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`user_id` text NOT NULL,
	`pharmacy_id` text,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`notification_type` text NOT NULL,
	`is_read` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_notif_user` ON `notification` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_notif_read` ON `notification` (`is_read`);--> statement-breakpoint
CREATE INDEX `idx_notif_sync` ON `notification` (`sync_status`);--> statement-breakpoint
CREATE TABLE `pharmacy` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`pharmacy_name` text NOT NULL,
	`license_number` text,
	`phone` text NOT NULL,
	`email` text,
	`address` text NOT NULL,
	`latitude` real,
	`longitude` real,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pharmacy_worker` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`user_id` text NOT NULL,
	`pharmacy_id` text NOT NULL,
	`designation` text NOT NULL,
	`joining_date` text NOT NULL,
	`employment_status` text DEFAULT 'active' NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pharmacy_worker_user_id_unique` ON `pharmacy_worker` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_worker_user` ON `pharmacy_worker` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_worker_pharmacy` ON `pharmacy_worker` (`pharmacy_id`);--> statement-breakpoint
CREATE INDEX `idx_worker_sync` ON `pharmacy_worker` (`sync_status`);--> statement-breakpoint
CREATE TABLE `purchase` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`pharmacy_id` text NOT NULL,
	`dealer_id` text NOT NULL,
	`worker_id` text NOT NULL,
	`invoice_number` text,
	`purchase_date` integer NOT NULL,
	`total_amount` real NOT NULL,
	`payment_status` text NOT NULL,
	`notes` text,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_purchase_dealer` ON `purchase` (`dealer_id`);--> statement-breakpoint
CREATE INDEX `idx_purchase_worker` ON `purchase` (`worker_id`);--> statement-breakpoint
CREATE INDEX `idx_purchase_date` ON `purchase` (`purchase_date`);--> statement-breakpoint
CREATE INDEX `idx_purchase_sync` ON `purchase` (`sync_status`);--> statement-breakpoint
CREATE TABLE `purchase_item` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`purchase_id` text NOT NULL,
	`med_id` text NOT NULL,
	`batch_id` text,
	`quantity` integer NOT NULL,
	`unit_purchase_price` real NOT NULL,
	`subtotal` real NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_purchase_item_purchase` ON `purchase_item` (`purchase_id`);--> statement-breakpoint
CREATE INDEX `idx_purchase_item_med` ON `purchase_item` (`med_id`);--> statement-breakpoint
CREATE INDEX `idx_purchase_item_sync` ON `purchase_item` (`sync_status`);--> statement-breakpoint
CREATE TABLE `sale_item` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`bill_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_selling_price` real NOT NULL,
	`subtotal` real NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_sale_item_bill` ON `sale_item` (`bill_id`);--> statement-breakpoint
CREATE INDEX `idx_sale_item_batch` ON `sale_item` (`batch_id`);--> statement-breakpoint
CREATE INDEX `idx_sale_item_sync` ON `sale_item` (`sync_status`);--> statement-breakpoint
CREATE TABLE `scan_item` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`pharmacy_id` text NOT NULL,
	`worker_id` text NOT NULL,
	`med_id` text,
	`image_reference` text,
	`detected_name` text,
	`detected_batch_number` text,
	`detected_expiry_date` text,
	`detected_manufacturing_date` text,
	`detected_barcode` text,
	`confidence_score` real,
	`verification_status` text DEFAULT 'pending' NOT NULL,
	`scanned_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'PENDING' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_scan_status` ON `scan_item` (`verification_status`);--> statement-breakpoint
CREATE INDEX `idx_scan_worker` ON `scan_item` (`worker_id`);--> statement-breakpoint
CREATE INDEX `idx_scan_sync` ON `scan_item` (`sync_status`);--> statement-breakpoint
CREATE TABLE `stock` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`batch_id` text NOT NULL,
	`quantity_available` integer DEFAULT 0 NOT NULL,
	`last_updated` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_batch_id_unique` ON `stock` (`batch_id`);--> statement-breakpoint
CREATE INDEX `idx_stock_batch` ON `stock` (`batch_id`);--> statement-breakpoint
CREATE INDEX `idx_stock_qty` ON `stock` (`quantity_available`);--> statement-breakpoint
CREATE INDEX `idx_stock_sync` ON `stock` (`sync_status`);--> statement-breakpoint
CREATE TABLE `sync_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`payload_json` text NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_sync_queue_created` ON `sync_queue` (`created_at`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`server_id` integer,
	`full_name` text NOT NULL,
	`email` text,
	`phone` text NOT NULL,
	`account_status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`sync_status` text DEFAULT 'SYNCED' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_user_phone` ON `user` (`phone`);--> statement-breakpoint
CREATE INDEX `idx_user_sync` ON `user` (`sync_status`);