CREATE TABLE `quote_pages` (
	`id` text PRIMARY KEY NOT NULL,
	`lead_id` text NOT NULL,
	`token` text NOT NULL,
	`content_json` text NOT NULL,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`revoked_at` integer,
	`accepted_at` integer,
	`accepted_name` text,
	`accepted_total` real,
	`last_viewed_at` integer,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quote_pages_token_unique` ON `quote_pages` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `quote_pages_one_live` ON `quote_pages` (`lead_id`) WHERE "quote_pages"."revoked_at" is null;