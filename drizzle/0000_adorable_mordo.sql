CREATE TABLE "games" (
	"id" text PRIMARY KEY NOT NULL,
	"white_user_id" text NOT NULL,
	"black_user_id" text NOT NULL,
	"winner" text,
	"reason" text NOT NULL,
	"moves" text[] NOT NULL,
	"white_clock_ms" integer NOT NULL,
	"black_clock_ms" integer NOT NULL,
	"started_at" timestamp (0) with time zone NOT NULL,
	"ended_at" timestamp (0) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (0) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_white_user_id_users_id_fk" FOREIGN KEY ("white_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_black_user_id_users_id_fk" FOREIGN KEY ("black_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "games_white_idx" ON "games" USING btree ("white_user_id");--> statement-breakpoint
CREATE INDEX "games_black_idx" ON "games" USING btree ("black_user_id");