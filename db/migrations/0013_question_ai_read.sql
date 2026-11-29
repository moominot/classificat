ALTER TABLE `question_definitions` ADD `ai_read` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `question_definitions` SET `ai_read` = 1 WHERE `key` IN ('score', 'bingos', 'best_word', 'board_image');
