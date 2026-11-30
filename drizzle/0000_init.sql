CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'act' NOT NULL,
	`day` text NOT NULL,
	`time` text DEFAULT '' NOT NULL,
	`end` text DEFAULT '' NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`cat` text DEFAULT 'otro' NOT NULL,
	`place_id` text,
	`notes` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`ref` text DEFAULT '' NOT NULL,
	`cost` integer,
	`link` text DEFAULT '' NOT NULL,
	`airline` text DEFAULT '' NOT NULL,
	`from` text DEFAULT '' NOT NULL,
	`to` text DEFAULT '' NOT NULL,
	`ts` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `places` (
	`id` text PRIMARY KEY NOT NULL,
	`google_place_id` text,
	`name` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`approx` integer DEFAULT false NOT NULL,
	`cat` text DEFAULT 'otro' NOT NULL,
	`primary_type` text,
	`note` text DEFAULT '' NOT NULL,
	`fetched_at` integer,
	`created_at` integer NOT NULL
);
