CREATE TABLE `achievements` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`badge_id` text NOT NULL,
	`unlocked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `achievements_badge_id_unique` ON `achievements` (`badge_id`);--> statement-breakpoint
CREATE TABLE `cart_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`run_id` text NOT NULL,
	`product_id` text,
	`name` text,
	`unit_price_minor` integer NOT NULL,
	`pricing_mode` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`weight_unit` text,
	`weight_milli` integer,
	`discount_minor` integer DEFAULT 0 NOT NULL,
	`discount_percent_bps` integer,
	`is_taxable` integer NOT NULL,
	`category_id` text,
	`added_via` text NOT NULL,
	`list_item_id` text,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `cart_items_run_idx` ON `cart_items` (`run_id`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`slug` text,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`sort_order` integer NOT NULL,
	`default_taxable` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_slug_unique` ON `categories` (`slug`);--> statement-breakpoint
CREATE TABLE `level_events` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`level` integer NOT NULL,
	`reached_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `level_events_level_unique` ON `level_events` (`level`);--> statement-breakpoint
CREATE TABLE `price_memory` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`product_id` text NOT NULL,
	`store_id` text NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`pricing_mode` text NOT NULL,
	`weight_unit` text,
	`currency` text NOT NULL,
	`observed_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `price_memory_lookup_idx` ON `price_memory` (`product_id`,`store_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`barcode` text,
	`normalized_name` text NOT NULL,
	`display_name` text NOT NULL,
	`brand` text,
	`category_id` text,
	`source` text NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_barcode_unique` ON `products` (`barcode`);--> statement-breakpoint
CREATE INDEX `products_name_idx` ON `products` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`store_id` text NOT NULL,
	`status` text NOT NULL,
	`currency` text NOT NULL,
	`time_zone` text NOT NULL,
	`local_date` text NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`budget_minor` integer NOT NULL,
	`tax_rate_bps` integer NOT NULL,
	`tax_included` integer NOT NULL,
	`coupon_minor` integer DEFAULT 0 NOT NULL,
	`subtotal_minor` integer DEFAULT 0 NOT NULL,
	`tax_minor` integer DEFAULT 0 NOT NULL,
	`estimated_total_minor` integer DEFAULT 0 NOT NULL,
	`actual_total_minor` integer,
	`savings_minor` integer,
	`credited_savings_minor` integer,
	`fired_alerts_mask` integer DEFAULT 0 NOT NULL,
	`note` text,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `runs_status_completed_idx` ON `runs` (`status`,`completed_at`);--> statement-breakpoint
CREATE INDEX `runs_store_idx` ON `runs` (`store_id`);--> statement-breakpoint
CREATE INDEX `runs_local_date_idx` ON `runs` (`local_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `runs_one_active` ON `runs` (`status`) WHERE status = 'active' AND deleted_at IS NULL;--> statement-breakpoint
CREATE TABLE `savings_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`name` text NOT NULL,
	`target_minor` integer NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`completed_at` integer
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`key` text NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settings_key_unique` ON `settings` (`key`);--> statement-breakpoint
CREATE TABLE `shopping_list_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`list_id` text NOT NULL,
	`product_id` text,
	`name` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`is_checked` integer DEFAULT false NOT NULL,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `shopping_lists`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `shopping_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`name` text NOT NULL,
	`store_id` text,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `stores` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`name` text NOT NULL,
	`tax_rate_bps` integer DEFAULT 0 NOT NULL,
	`tax_included` integer DEFAULT true NOT NULL,
	`is_default` integer DEFAULT false NOT NULL
);
