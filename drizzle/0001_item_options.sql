CREATE TABLE `item_options` (
	`item_id` text NOT NULL,
	`place_id` text NOT NULL,
	`pos` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`item_id`, `place_id`),
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE cascade
);
