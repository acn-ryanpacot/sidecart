INSERT OR IGNORE INTO sync_state (key, value) VALUES ('deviceId', lower(hex(randomblob(16))));
--> statement-breakpoint
INSERT OR IGNORE INTO sync_state (key, value) VALUES ('applying', '0');
--> statement-breakpoint
UPDATE runs SET device_id = (SELECT value FROM sync_state WHERE key = 'deviceId') WHERE device_id IS NULL;
--> statement-breakpoint
PRAGMA defer_foreign_keys = ON;
--> statement-breakpoint
UPDATE products SET category_id = 'cat-' || (SELECT slug FROM categories WHERE categories.id = products.category_id) WHERE category_id IN (SELECT id FROM categories WHERE slug IS NOT NULL AND id <> 'cat-' || slug);
--> statement-breakpoint
UPDATE cart_items SET category_id = 'cat-' || (SELECT slug FROM categories WHERE categories.id = cart_items.category_id) WHERE category_id IN (SELECT id FROM categories WHERE slug IS NOT NULL AND id <> 'cat-' || slug);
--> statement-breakpoint
UPDATE categories SET id = 'cat-' || slug WHERE slug IS NOT NULL AND id <> 'cat-' || slug;
--> statement-breakpoint
UPDATE achievements SET id = 'badge-' || badge_id WHERE id <> 'badge-' || badge_id;
--> statement-breakpoint
UPDATE level_events SET id = 'level-' || level WHERE id <> 'level-' || level;
--> statement-breakpoint
UPDATE settings SET id = 'setting-' || key WHERE id <> 'setting-' || key;
--> statement-breakpoint
CREATE TRIGGER sync_stores_insert AFTER INSERT ON stores WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('stores', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_stores_update AFTER UPDATE ON stores WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('stores', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_products_insert AFTER INSERT ON products WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('products', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_products_update AFTER UPDATE ON products WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('products', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_price_memory_insert AFTER INSERT ON price_memory WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('price_memory', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_price_memory_update AFTER UPDATE ON price_memory WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('price_memory', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_runs_insert AFTER INSERT ON runs WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('runs', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_runs_update AFTER UPDATE ON runs WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('runs', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_cart_items_insert AFTER INSERT ON cart_items WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('cart_items', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_cart_items_update AFTER UPDATE ON cart_items WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('cart_items', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_shopping_lists_insert AFTER INSERT ON shopping_lists WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('shopping_lists', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_shopping_lists_update AFTER UPDATE ON shopping_lists WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('shopping_lists', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_shopping_list_items_insert AFTER INSERT ON shopping_list_items WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('shopping_list_items', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_shopping_list_items_update AFTER UPDATE ON shopping_list_items WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('shopping_list_items', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_savings_goals_insert AFTER INSERT ON savings_goals WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('savings_goals', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_savings_goals_update AFTER UPDATE ON savings_goals WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('savings_goals', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_achievements_insert AFTER INSERT ON achievements WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('achievements', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_achievements_update AFTER UPDATE ON achievements WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('achievements', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_level_events_insert AFTER INSERT ON level_events WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('level_events', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_level_events_update AFTER UPDATE ON level_events WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('level_events', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_settings_insert AFTER INSERT ON settings WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' AND NEW.key IN ('monthlyBudgetMinor') BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('settings', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
--> statement-breakpoint
CREATE TRIGGER sync_settings_update AFTER UPDATE ON settings WHEN (SELECT value FROM sync_state WHERE key = 'applying') IS NOT '1' AND NEW.key IN ('monthlyBudgetMinor') BEGIN INSERT INTO sync_outbox (table_name, row_id, seq) VALUES ('settings', NEW.id, (SELECT coalesce(max(seq), 0) + 1 FROM sync_outbox)) ON CONFLICT (table_name, row_id) DO UPDATE SET seq = excluded.seq; END;
