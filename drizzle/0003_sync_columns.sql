CREATE TABLE `sync_outbox` (
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`seq` integer NOT NULL,
	PRIMARY KEY(`table_name`, `row_id`)
);
--> statement-breakpoint
CREATE TABLE `sync_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
DROP INDEX `runs_one_active`;--> statement-breakpoint
ALTER TABLE `runs` ADD `device_id` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `completed_by` text;--> statement-breakpoint
CREATE UNIQUE INDEX `runs_one_active_per_device` ON `runs` (`device_id`) WHERE status = 'active' AND deleted_at IS NULL;