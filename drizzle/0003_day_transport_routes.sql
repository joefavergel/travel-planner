CREATE TABLE `day_transport` (
	`day` text NOT NULL,
	`pos` integer NOT NULL,
	`start` text DEFAULT '' NOT NULL,
	`end` text DEFAULT '' NOT NULL,
	`mode` text NOT NULL,
	PRIMARY KEY(`day`, `pos`)
);
--> statement-breakpoint
CREATE TABLE `route_legs` (
	`key` text PRIMARY KEY NOT NULL,
	`polyline` text,
	`distance_m` integer,
	`duration_s` integer,
	`fetched_at` integer NOT NULL
);
