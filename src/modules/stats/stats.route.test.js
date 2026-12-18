import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { createStatsRouter } from "./stats.route.js";

const calls = [];
const reader = {
  getRecord: async (id) => {
    calls.push(["record", id]);
    return { games: 2, wins: 1, losses: 1, draws: 0 };
  },
  getHistory: async (id, opts) => {
    calls.push(["history", id, opts]);
    return [];
  },
  getGame: async (id) => (id === "g1" ? { id: "g1", moves: ["e4"] } : null),
};

// stands in for the real login middleware: user comes from a test header
const authenticate = (req, res, next) => {
  const user = req.get("x-test-user");
  if (!user) return res.status(401).json({ error: "unauthorized" });
  req.userId = user;
  next();
};

let server;
let base;

before(async () => {
  const app = express();
  app.use(createStatsRouter(reader, { authenticate }));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => (calls.length = 0));

const get = (path, user) =>
  fetch(base + path, { headers: user ? { "x-test-user": user } : {} });

test("/me/record is 401 without login", async () => {
  const res = await get("/me/record");
  assert.equal(res.status, 401);
  assert.equal(calls.length, 0);
});

test("/me/record uses the logged-in user", async () => {
  const res = await get("/me/record", "u1");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    games: 2,
    wins: 1,
    losses: 1,
    draws: 0,
  });
  assert.deepEqual(calls, [["record", "u1"]]);
});

test("/me/history is 401 without login", async () => {
  assert.equal((await get("/me/history")).status, 401);
});

test("/me/history parses limit and offset", async () => {
  const res = await get("/me/history?limit=5&offset=10", "u1");
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [["history", "u1", { limit: 5, offset: 10 }]]);
});

test("/me/history ignores non-numeric paging", async () => {
  await get("/me/history?limit=abc&offset=-1", "u1");
  assert.deepEqual(calls, [
    ["history", "u1", { limit: undefined, offset: undefined }],
  ]);
});

test("/users/:id/record needs no login", async () => {
  const res = await get("/users/u2/record");
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [["record", "u2"]]);
});

test("/users/:id/history needs no login and parses paging", async () => {
  const res = await get("/users/u2/history?limit=3");
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [["history", "u2", { limit: 3, offset: undefined }]]);
});

test("/games/:id returns the game", async () => {
  const res = await get("/games/g1");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: "g1", moves: ["e4"] });
});

test("/games/:id is 404 for an unknown id", async () => {
  const res = await get("/games/nope");
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "not_found" });
});
