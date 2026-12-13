ALTER TABLE `runs` ADD `quest_id` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `quest_completed` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `list_id` text REFERENCES shopping_lists(id);