import { randomUUID } from "node:crypto";
import { pgTable, text, integer, timestamp, index } from "drizzle-orm/pg-core";

const time = (name) => timestamp(name, { withTimezone: true, precision: 0 });

export const users = pgTable("users", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  createdAt: time("created_at").notNull().defaultNow(),
});

const player = (name) => text(name).notNull().references(() => users.id);

export const games = pgTable(
  "games",
  {
    id: text("id").primaryKey(), // matchId
    whiteUserId: player("white_user_id"),
    blackUserId: player("black_user_id"),
    winner: text("winner"), // "white" | "black" | null = draw
    reason: text("reason").notNull(),
    moves: text("moves").array().notNull(),
    whiteClockMs: integer("white_clock_ms").notNull(),
    blackClockMs: integer("black_clock_ms").notNull(),
    startedAt: time("started_at").notNull(),
    endedAt: time("ended_at").notNull(),
  },
  (t) => [
    index("games_white_idx").on(t.whiteUserId),
    index("games_black_idx").on(t.blackUserId),
  ],
);