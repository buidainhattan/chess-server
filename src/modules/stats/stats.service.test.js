import { test } from "node:test";
import assert from "node:assert/strict";
import { createResultSaver, createStatsReader } from "./stats.service.js";

const fakeMatch = (overrides = {}, whiteUserId = null, blackUserId = null) => ({
  matchId: "m1",
  players: {
    white: { guestId: "g1", userId: whiteUserId },
    black: { guestId: "g2", userId: blackUserId },
  },
  started: true,
  winner: "white",
  reason: "resign",
  moves: ["e4", "e5"],
  clock: { white: 1000.4, black: 2000 },
  startedAt: new Date(),
  endedAt: new Date(),
  ...overrides,
});

const setup = () => {
  const saved = [];
  const save = createResultSaver({ insertGame: async (g) => saved.push(g) });
  return { saved, save };
};

test("saves a game with an account player, guest side as 'guest'", async () => {
  const { saved, save } = setup();
  await save(fakeMatch({}, "u1", null));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].whiteUserId, "u1");
  assert.equal(saved[0].blackUserId, "guest");
  assert.equal(saved[0].whiteClockMs, 1000);
});

test("skips a game between two guests", async () => {
  const { saved, save } = setup();
  await save(fakeMatch());
  assert.equal(saved.length, 0);
});

test("skips a match that never started", async () => {
  const { saved, save } = setup();
  await save(fakeMatch({ started: false, reason: "aborted" }, "u1", "u2"));
  assert.equal(saved.length, 0);
});

test("history paging is clamped", async () => {
  let args;
  const reader = createStatsReader({
    getHistory: async (_id, paging) => ((args = paging), []),
  });
  await reader.getHistory("u1", { limit: 1000, offset: -5 });
  assert.deepEqual(args, { limit: 100, offset: 0 });
  await reader.getHistory("u1");
  assert.deepEqual(args, { limit: 20, offset: 0 });
});
