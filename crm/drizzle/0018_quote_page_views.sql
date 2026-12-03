ALTER TABLE `quote_pages` ADD `first_viewed_at` integer;--> statement-breakpoint
ALTER TABLE `quote_pages` ADD `view_count` integer DEFAULT 0 NOT NULL;