CREATE TABLE `movements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`employee_id` integer NOT NULL,
	`type` text NOT NULL,
	`quantity` integer NOT NULL,
	`note` text,
	`idempotency_key` text NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "movements_quantity_positive" CHECK("movements"."quantity" > 0),
	CONSTRAINT "movements_type_known" CHECK("movements"."type" in ('receipt', 'withdrawal'))
);
--> statement-breakpoint
CREATE INDEX `movements_product_id_id_index` ON `movements` (`product_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `movements_employee_idempotency_key_unique` ON `movements` (`employee_id`,`idempotency_key`);