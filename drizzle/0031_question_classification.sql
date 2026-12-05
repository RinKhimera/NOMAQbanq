CREATE TYPE "public"."care_dimension" AS ENUM('health_promotion', 'acute', 'chronic', 'psychosocial');--> statement-breakpoint
CREATE TYPE "public"."physician_activity" AS ENUM('assessment', 'management', 'communication', 'professional');--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "care_dimension" "care_dimension";--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "physician_activity" "physician_activity";