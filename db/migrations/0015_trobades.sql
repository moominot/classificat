ALTER TABLE `tournaments` ADD `meetups_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `meetups` ADD `status` text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE `meetup_attendance` ADD `source` text DEFAULT 'player' NOT NULL;--> statement-breakpoint
ALTER TABLE `meetup_attendance` ADD `match_id` text REFERENCES matches(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `meetup_attendance` ADD `rival_contacted` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `meetup_attendance` ADD `device_id` text;--> statement-breakpoint
ALTER TABLE `meetup_attendance` ADD `account_id` text;--> statement-breakpoint
CREATE TABLE `meetup_matches` (
	`meetup_id` text NOT NULL,
	`match_id` text NOT NULL,
	PRIMARY KEY(`meetup_id`, `match_id`),
	FOREIGN KEY (`meetup_id`) REFERENCES `meetups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `meetup_matches_match_idx` ON `meetup_matches` (`match_id`);
