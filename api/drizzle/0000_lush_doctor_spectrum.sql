CREATE TABLE `app_keys` (
	`kid` text PRIMARY KEY NOT NULL,
	`private_jwk` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `app_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`account_email` text NOT NULL,
	`account_name` text NOT NULL,
	`account_avatar` text NOT NULL,
	`account_locale` text DEFAULT 'en' NOT NULL,
	`compact_rows` integer DEFAULT false NOT NULL,
	`reduced_motion` integer DEFAULT false NOT NULL,
	`notification_level` text DEFAULT 'important' NOT NULL,
	`administrator` integer DEFAULT false NOT NULL,
	`permissions` text NOT NULL,
	`id_token` text NOT NULL,
	`sid` text NOT NULL,
	`access_token` text NOT NULL,
	`refresh_token` text,
	`access_token_expires_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `app_sessions_expires_at_index` ON `app_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `app_sessions_sid_index` ON `app_sessions` (`sid`);--> statement-breakpoint
CREATE TABLE `app_sign_in_attempts` (
	`state` text PRIMARY KEY NOT NULL,
	`code_verifier` text NOT NULL,
	`return_path` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`vault_id` text NOT NULL,
	`content` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`trashed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `items_account_id_index` ON `items` (`account_id`);--> statement-breakpoint
CREATE INDEX `items_trashed_at_index` ON `items` (`trashed_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`account_id` text PRIMARY KEY NOT NULL,
	`content` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `unlock_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`verifier_hash` text NOT NULL,
	`secret` text NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer
);
--> statement-breakpoint
CREATE INDEX `unlock_keys_account_id_index` ON `unlock_keys` (`account_id`);--> statement-breakpoint
CREATE TABLE `vault_keys` (
	`account_id` text PRIMARY KEY NOT NULL,
	`kdf` text NOT NULL,
	`salt` text NOT NULL,
	`by_password` text NOT NULL,
	`by_recovery` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `vaults` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`content` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `vaults_account_id_index` ON `vaults` (`account_id`);