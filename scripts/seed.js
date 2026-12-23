import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { users, games } from "../src/db/schema.js";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

const game = (n, whiteUserId, blackUserId, winner, reason) => ({
  id: `seed-game-${n}`,
  whiteUserId,
  blackUserId,
  winner,
  reason,
  moves: ["e4", "e5", "Nf3"], // placeholder, not a real finished game
  whiteClockMs: 500_000,
  blackClockMs: 450_000,
  startedAt: new Date(`2026-12-0${n}T10:00:00Z`),
  endedAt: new Date(`2026-12-0${n}T10:10:00Z`),
});

try {
  await db
    .insert(users)
    .values(
      ["seed-alice", "seed-bob", "guest"].map((id) => ({
        id,
        name: id,
        email: `${id}@users.invalid`,
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(games)
    .values([
      game(1, "seed-alice", "seed-bob", "white", "checkmate"),
      game(2, "seed-bob", "seed-alice", "white", "timeout"),
      game(3, "seed-alice", "guest", null, "stalemate"),
    ])
    .onConflictDoNothing();

  console.log("Seed done");
} finally {
  await pool.end();
}
