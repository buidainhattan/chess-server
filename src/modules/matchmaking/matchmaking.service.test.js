import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { joinQueue, leaveQueue } from "./matchmaking.service.js";
import { createMatch, markReady, resign } from "../match/match.service.js";

// the queue is shared module state, so clear it between tests
afterEach(() => {
  leaveQueue("g1", "s1");
  leaveQueue("g1", "s1-new");
  leaveQueue("g2", "s2");
});

test("one player waits", () => {
  assert.equal(joinQueue("g1", "s1"), null);
});

test("two players match, first is white", () => {
  joinQueue("g1", "s1");
  const match = joinQueue("g2", "s2");

  assert.ok(match.matchId);
  assert.equal(match.white.guestId, "g1");
  assert.equal(match.black.guestId, "g2");
});

test("same guest is not matched with themselves", () => {
  joinQueue("g1", "s1");
  assert.equal(joinQueue("g1", "s1-new"), null);
});

test("player who left is not matched", () => {
  joinQueue("g1", "s1");
  leaveQueue("g1", "s1");
  assert.equal(joinQueue("g2", "s2"), null);
});

test("stale tab cannot remove the newer entry", () => {
  joinQueue("g1", "s1");
  joinQueue("g1", "s1-new");
  leaveQueue("g1", "s1");

  const match = joinQueue("g2", "s2");
  assert.equal(match.white.socketId, "s1-new");
});

test("guest in a match cannot requeue", () => {
  createMatch({
    matchId: "m-block",
    white: { guestId: "g1", socketId: "s1" },
    black: { guestId: "g2", socketId: "s2" },
  });
  assert.deepEqual(joinQueue("g1", "s1"), { error: "in_match" });
  markReady("g1"); // new: the match must start before anyone can resign
  markReady("g2"); // new
  resign("g1"); // frees both players
  assert.equal(joinQueue("g1", "s1"), null);
});

test("userId reaches the match players, guests get null", () => {
  joinQueue("g1", "s1", "u1");
  const found = joinQueue("g2", "s2");
  const match = createMatch(found);
  assert.equal(match.players.white.userId, "u1");
  assert.equal(match.players.black.userId, null);
  markReady("g1");
  markReady("g2");
  resign("g1"); // frees both players
});
