CREATE TABLE `inquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`data` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `inquiries_created` ON `inquiries` (`created`);--> statement-breakpoint
CREATE INDEX `inquiries_expires` ON `inquiries` (`expires`);