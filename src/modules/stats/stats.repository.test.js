import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createDb } from "../../db/index.js";
import { users, games } from "../../db/schema.js";
import { createStatsRepository } from "./stats.repository.js";

const { db, pool } = createDb();
const repo = createStatsRepository(db);
after(() => pool.end()); // otherwise node --test never exits

test("insertGame stores a game once", async () => {
  const userId = `test-${randomUUID()}`;
  const id = randomUUID();
  await db.insert(users).values({ id: userId });
  const game = {
    id,
    whiteUserId: userId,
    blackUserId: "guest",
    winner: "white",
    reason: "resign",
    moves: ["e4", "e5"],
    whiteClockMs: 1000,
    blackClockMs: 2000,
    startedAt: new Date(),
    endedAt: new Date(),
  };
  try {
    await repo.insertGame(game);
    await repo.insertGame(game); // duplicate is ignored
    const rows = await db.select().from(games).where(eq(games.id, id));
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].moves, ["e4", "e5"]);
    assert.equal(rows[0].blackUserId, "guest");
  } finally {
    await db.delete(games).where(eq(games.id, id));
    await db.delete(users).where(eq(users.id, userId));
  }
});
