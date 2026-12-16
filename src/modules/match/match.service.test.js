import { test, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import {
  createMatch,
  getMatchByGuest,
  markReady,
  clockOf,
  makeMove,
  resign,
  offerDraw,
  acceptDraw,
  declineDraw,
  handleDisconnect,
  handleReconnect,
  setEndListener,
  setResultSaver,
  isStale,
  getForSync,
  opponentGraceMs,
  RECONNECT_GRACE_MS,
  READY_TIMEOUT_MS,
  MATCH_RETENTION_MS,
} from "./match.service.js";
import { INITIAL_TIME_MS } from "./match.repository.js";

// repo is shared module state, so every test gets fresh ids
let n = 0;
const create = () => {
  n++;
  const white = { guestId: `w${n}`, socketId: `sw${n}` };
  const black = { guestId: `b${n}`, socketId: `sb${n}` };
  const match = createMatch({ matchId: `m${n}`, white, black });
  return { match, w: white.guestId, b: black.guestId };
};
const mv = (guestId, uci) =>
  makeMove(guestId, { from: uci.slice(0, 2), to: uci.slice(2, 4) });

const start = () => {
  const game = create();
  markReady(game.w);
  markReady(game.b);
  return game;
};

test("match starts only when both are ready", () => {
  const { w, b } = create();
  assert.equal(mv(w, "e2e4").error, "not_started");
  assert.equal(resign(w).error, "not_started");
  assert.equal(markReady(w).justStarted, false);
  assert.equal(markReady(b).justStarted, true);
});

test("match is aborted if not ready in time", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { match, w } = create();
  markReady(w);
  mock.timers.tick(READY_TIMEOUT_MS);
  assert.equal(match.reason, "aborted");
  assert.equal(getMatchByGuest(w), undefined);
});

test("disconnect before start clears ready", () => {
  const { match, w, b } = create();
  markReady(w);
  handleDisconnect(w, match.players.white.socketId);
  assert.equal(markReady(b).justStarted, false);
});

// match:ended is emitted in a microtask, so tests that check it await one
const tick = () => Promise.resolve();

let ended = [];
setEndListener((match) => ended.push(match));

afterEach(() => {
  mock.timers.reset();
  ended = [];
});

test("createMatch indexes both players", () => {
  const { match, w, b } = start();
  assert.equal(getMatchByGuest(w), match);
  assert.equal(getMatchByGuest(b), match);
  assert.equal(match.status, "active");
});

test("legal move updates history and turn", () => {
  const { match, w } = start();
  const res = mv(w, "e2e4");

  assert.equal(res.san, "e4");
  assert.deepEqual(match.moves, ["e4"]);
  assert.equal(match.game.turn(), "b");
});

test("cannot move out of turn", () => {
  const { b } = start();
  assert.equal(mv(b, "e7e5").error, "not_your_turn");
});

test("illegal move is rejected and does not change state", () => {
  const { match, w } = start();
  assert.equal(mv(w, "e2e5").error, "illegal_move");
  assert.equal(match.moves.length, 0);
});

test("checkmate ends the match and frees both players", async () => {
  const { match, w, b } = start();
  mv(w, "f2f3");
  mv(b, "e7e5");
  mv(w, "g2g4");
  mv(b, "d8h4"); // fool's mate
  await tick();

  assert.equal(match.status, "ended");
  assert.equal(match.winner, "black");
  assert.equal(match.reason, "checkmate");
  assert.equal(getMatchByGuest(w), undefined);
  assert.equal(getMatchByGuest(b), undefined);
  assert.deepEqual(ended, [match]);
});

test("threefold repetition is a draw", () => {
  const { match, w, b } = start();
  for (let i = 0; i < 2; i++) {
    mv(w, "g1f3");
    mv(b, "g8f6");
    mv(w, "f3g1");
    mv(b, "f6g8");
  }
  assert.equal(match.status, "ended");
  assert.equal(match.winner, null);
  assert.equal(match.reason, "repetition");
});

test("resign gives the win to the opponent, once", () => {
  const { match, w, b } = start();
  assert.ok(resign(w).match);

  assert.equal(match.winner, "black");
  assert.equal(match.reason, "resign");
  assert.equal(resign(b).error, "no_match");
});

test("draw offer: cannot accept your own, opponent can accept", () => {
  const { match, w, b } = start();
  offerDraw(w);

  assert.equal(match.drawOffer, "white");
  assert.equal(acceptDraw(w).error, "no_offer");
  acceptDraw(b);
  assert.equal(match.winner, null);
  assert.equal(match.reason, "draw_agreed");
});

test("second offer while one is pending is rejected", () => {
  const { w, b } = start();
  offerDraw(w);
  assert.equal(offerDraw(b).error, "offer_pending");
});

test("decline and any move clear the offer", () => {
  const { match, w, b } = start();
  offerDraw(w);
  declineDraw(b);
  assert.equal(match.drawOffer, null);

  offerDraw(w);
  mv(w, "e2e4");
  assert.equal(match.drawOffer, null);
});

test("disconnect past the grace period forfeits the match", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { match, w } = start();

  handleDisconnect(w, match.players.white.socketId);
  mock.timers.tick(RECONNECT_GRACE_MS);
  await tick();

  assert.equal(match.winner, "black");
  assert.equal(match.reason, "abandoned");
});

test("reconnect inside the grace period keeps the match", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { match, w } = start();

  handleDisconnect(w, match.players.white.socketId);
  mock.timers.tick(RECONNECT_GRACE_MS - 1);
  handleReconnect(w, "new-socket");
  mock.timers.tick(RECONNECT_GRACE_MS);

  assert.equal(match.status, "active");
  assert.equal(match.players.white.socketId, "new-socket");
});

test("stale tab disconnect does not start the timer", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { match, w } = start();

  assert.equal(handleDisconnect(w, "old-tab"), null);
  mock.timers.tick(RECONNECT_GRACE_MS);
  assert.equal(match.status, "active");
});

test("records last move and captured pieces", () => {
  const { match, w, b } = start();
  mv(w, "e2e4");
  mv(b, "d7d5");
  mv(w, "e4d5");
  assert.deepEqual(match.lastMove, { from: "e4", to: "d5" });
  assert.deepEqual(match.captured, { white: ["p"], black: [] });
});

test("sync returns an ended match to its players only", () => {
  const { match, w, b } = start();
  resign(w);
  assert.equal(getForSync(b), null);
  assert.equal(getForSync(b, match.matchId), match);
  assert.equal(getForSync("stranger", match.matchId), null);
});

test("an old socket is stale after another takes the seat", () => {
  const { match, w } = start();
  const old = match.players.white.socketId;
  handleReconnect(w, "new-tab");
  assert.equal(isStale(w, old), true);
  assert.equal(isStale(w, "new-tab"), false);
});

test("opponent grace time is reported while disconnected", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { match, w, b } = start();
  assert.equal(opponentGraceMs(match, w), null);
  handleDisconnect(b, match.players.black.socketId);
  mock.timers.tick(5_000);
  assert.equal(opponentGraceMs(match, w), RECONNECT_GRACE_MS - 5_000);
});

// mock.timers doesn't cover performance.now, so drive both together
const fakeClock = () => {
  let now = 0;
  mock.method(performance, "now", () => now);
  mock.timers.enable({ apis: ["setTimeout"] });
  return (ms) => {
    now += ms;
    mock.timers.tick(ms);
  };
};

test("only the side to move loses time", () => {
  const advance = fakeClock();
  const { match, w, b } = start();
  advance(5_000);
  mv(w, "e2e4");
  advance(3_000);
  mv(b, "e7e5");
  assert.equal(match.clock.white, INITIAL_TIME_MS - 5_000);
  assert.equal(match.clock.black, INITIAL_TIME_MS - 3_000);
  mock.restoreAll();
});

test("running out of time loses the match", () => {
  const advance = fakeClock();
  const { match } = start();
  advance(INITIAL_TIME_MS);
  assert.equal(match.reason, "timeout");
  assert.equal(match.winner, "black");
  assert.equal(match.clock.white, 0);
  mock.restoreAll();
});

test("timeout is a draw if the opponent has only a king", () => {
  const advance = fakeClock();
  const { match } = start();
  match.game.load("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1");
  advance(INITIAL_TIME_MS);
  assert.equal(match.reason, "timeout");
  assert.equal(match.winner, null);
  mock.restoreAll();
});

test("clock snapshot shows the running side", () => {
  const advance = fakeClock();
  const { match, w, b } = create();
  assert.equal(clockOf(match).running, null);
  markReady(w);
  markReady(b);
  advance(2_000);
  assert.deepEqual(clockOf(match), {
    white: INITIAL_TIME_MS - 2_000,
    black: INITIAL_TIME_MS,
    running: "white",
  });
  resign(w);
  assert.equal(clockOf(match).running, null);
  assert.equal(clockOf(match).white, INITIAL_TIME_MS - 2_000);
  mock.restoreAll();
});

test("ended match is removed after the retention window", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { match, w } = start();
  resign(w);
  mock.timers.tick(MATCH_RETENTION_MS - 1);
  assert.equal(getForSync(w, match.matchId), match);
  mock.timers.tick(1);
  assert.equal(getForSync(w, match.matchId), null);
});

test("save hook gets the ended match and its failure is contained", async () => {
  const saved = [];
  const log = mock.method(console, "error", () => {});
  setResultSaver(async (m) => {
    saved.push(m);
    throw new Error("db down");
  });
  const { match, w } = start();
  resign(w);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(saved, [match]);
  assert.equal(log.mock.callCount(), 1);
  setResultSaver(() => {});
  mock.restoreAll();
});

test("records start and end dates", () => {
  const { match, w } = start();
  assert.ok(match.startedAt instanceof Date);
  assert.equal(match.endedAt, null);
  resign(w);
  assert.ok(match.endedAt instanceof Date);
});
