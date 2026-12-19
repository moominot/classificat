CREATE TABLE `account_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`tournament_id` text NOT NULL,
	`person_id` text NOT NULL,
	`entry_id` text,
	`device_id` text,
	`contact` text NOT NULL,
	`message` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`invitation_id` text,
	`reviewed_by` text,
	`reviewed_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`reviewed_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `account_requests_tournament_idx` ON `account_requests` (`tournament_id`,`status`);--> statement-breakpoint
CREATE INDEX `account_requests_person_idx` ON `account_requests` (`person_id`);
