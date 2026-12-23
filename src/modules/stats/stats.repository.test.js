import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { createDb } from "../../db/index.js";
import { users, games } from "../../db/schema.js";
import { createStatsRepository } from "./stats.repository.js";

const { db, pool } = createDb();
const repo = createStatsRepository(db);
after(() => pool.end()); // otherwise node --test never exits

const mkUser = (id) => ({ id, name: id, email: `${id}@users.invalid` });
const mkGame = (id, whiteUserId, blackUserId, winner, second) => ({
  id,
  whiteUserId,
  blackUserId,
  winner,
  reason: winner ? "resign" : "draw_agreed",
  moves: ["e4"],
  whiteClockMs: 1000,
  blackClockMs: 1000,
  startedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, second)),
  endedAt: new Date(Date.UTC(2026, 0, 1, 0, 1, second)),
});

test("insertGame stores a game once", async () => {
  const userId = `test-${randomUUID()}`;
  const id = randomUUID();
  await db.insert(users).values(mkUser(userId));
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

test("record and history are calculated from saved games", async () => {
  const [a, b] = [`test-${randomUUID()}`, `test-${randomUUID()}`];
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  await db.insert(users).values([mkUser(a), mkUser(b)]);
  try {
    await db.insert(games).values([
      mkGame(ids[0], a, b, "white", 0), // a beats b
      mkGame(ids[1], "guest", a, "white", 1), // a loses to a guest
      mkGame(ids[2], a, b, null, 2), // draw
    ]);
    assert.deepEqual(await repo.getRecord(a), {
      games: 3,
      wins: 1,
      losses: 1,
      draws: 1,
    });
    assert.deepEqual(await repo.getRecord(b), {
      games: 2,
      wins: 0,
      losses: 1,
      draws: 1,
    });
    assert.deepEqual(await repo.getRecord("nobody"), {
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
    });

    const history = await repo.getHistory(a, { limit: 2, offset: 1 });
    assert.deepEqual(
      history.map((g) => g.id),
      [ids[1], ids[0]],
    );
    assert.equal(history[0].moves, undefined);
    assert.equal((await repo.getGame(ids[0])).moves[0], "e4");
    assert.equal(await repo.getGame(randomUUID()), null);
  } finally {
    await db.delete(games).where(inArray(games.id, ids));
    await db.delete(users).where(inArray(users.id, [a, b]));
  }
});
