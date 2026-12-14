import { describe, test, before, after, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { io as connectClient } from "socket.io-client";
import { createServer } from "../../server.js";
import { READY_TIMEOUT_MS, RECONNECT_GRACE_MS } from "./match.service.js";
import { INITIAL_TIME_MS } from "./match.repository.js";

let io;
let url;
const clients = [];

before(async () => {
  const app = createServer();
  io = app.io;
  await new Promise((resolve) => app.server.listen(0, resolve));
  url = `http://localhost:${app.server.address().port}`;
});

after(() => io.close());

// setImmediate, so it still works while setTimeout is mocked
const until = async (condition) => {
  while (!condition()) await new Promise((resolve) => setImmediate(resolve));
};

afterEach(async () => {
  mock.timers.reset();
  mock.restoreAll();
  clients.splice(0).forEach((c) => c.socket.disconnect());
  await until(() => io.sockets.sockets.size === 0);
});

// buffers every event, so none is missed before a test asks for it
const connect = async (token) => {
  const socket = connectClient(url, {
    auth: { token },
    transports: ["websocket"],
    forceNew: true,
    reconnection: false,
  });
  const inbox = [];
  socket.onAny((event, data) => inbox.push({ event, data }));
  const client = {
    socket,
    inbox,
    next: async (event) => {
      await until(() => inbox.some((m) => m.event === event));
      return inbox.splice(
        inbox.findIndex((m) => m.event === event),
        1,
      )[0].data;
    },
    has: (event) => inbox.some((m) => m.event === event),
    send: (event, ...args) => socket.emitWithAck(event, ...args),
    // round trip: everything sent before this has been handled
    flush: () => socket.emitWithAck("match:sync", {}),
  };
  clients.push(client);
  client.token = (await client.next("session")).token;
  return client;
};

const join = async (white, black) => {
  white.socket.emit("queue:join");
  await white.flush();
  black.socket.emit("queue:join");
  const found = await white.next("match:found");
  await black.next("match:found");
  return found.matchId;
};

const pair = async () => {
  const white = await connect();
  const black = await connect();
  const matchId = await join(white, black);
  return { white, black, matchId };
};

const ready = async (white, black) => {
  await white.send("match:ready");
  await black.send("match:ready");
  await white.next("match:start");
  await black.next("match:start");
};

const start = async () => {
  const game = await pair();
  await ready(game.white, game.black);
  return game;
};

const move = (client, uci) =>
  client.send("move", { from: uci.slice(0, 2), to: uci.slice(2, 4) });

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

describe("socket", { timeout: 5_000 }, () => {
  test("pairs two players, first in queue is white", async () => {
    const white = await connect();
    const black = await connect();
    white.socket.emit("queue:join");
    await white.flush();
    black.socket.emit("queue:join");
    const a = await white.next("match:found");
    const b = await black.next("match:found");
    assert.equal(a.color, "white");
    assert.equal(b.color, "black");
    assert.equal(a.matchId, b.matchId);
  });

  test("leaving the queue prevents pairing", async () => {
    const a = await connect();
    const b = await connect();
    a.socket.emit("queue:join");
    a.socket.emit("queue:leave");
    await a.flush();
    b.socket.emit("queue:join");
    await b.flush();
    assert.equal(b.has("match:found"), false);
  });

  test("joining during a match returns in_match", async () => {
    const { white } = await pair();
    white.socket.emit("queue:join");
    assert.deepEqual(await white.next("queue:error"), { error: "in_match" });
  });

  test("ready handshake: waiting, then start with clock", async () => {
    const { white, black, matchId } = await pair();
    assert.deepEqual(await white.send("match:ready"), { ok: true });
    const waiting = await white.next("match:waiting");
    assert.equal(waiting.matchId, matchId);
    assert.ok(waiting.remainingMs > 0);

    await black.send("match:ready");
    for (const player of [white, black]) {
      const { clock } = await player.next("match:start");
      assert.equal(clock.running, "white");
      assert.equal(clock.black, INITIAL_TIME_MS);
    }
  });

  test("actions before the start return not_started", async () => {
    const { white } = await pair();
    const expected = { error: "not_started" };
    assert.deepEqual(await move(white, "e2e4"), expected);
    assert.deepEqual(await white.send("resign"), expected);
    assert.deepEqual(await white.send("draw:offer"), expected);
  });

  test("aborted when not ready in time", async () => {
    const white = await connect();
    const black = await connect();
    mock.timers.enable({ apis: ["setTimeout"] });
    await join(white, black);
    mock.timers.tick(READY_TIMEOUT_MS);
    for (const player of [white, black]) {
      const ended = await player.next("match:ended");
      assert.equal(ended.reason, "aborted");
      assert.equal(ended.winner, null);
    }
  });

  test("disconnect before start clears ready", async () => {
    const { white, black } = await pair();
    await white.send("match:ready");
    white.socket.disconnect();
    await until(() => io.sockets.sockets.size === 1);
    await black.send("match:ready");
    await black.flush();
    assert.equal(black.has("match:start"), false);
    assert.equal(black.has("opponent:disconnected"), false);
  });

  test("moves are broadcast, bad moves are not", async () => {
    const { white, black } = await start();
    assert.deepEqual(await move(black, "e7e5"), { error: "not_your_turn" });
    assert.deepEqual(await move(white, "e2e5"), { error: "illegal_move" });
    assert.deepEqual(await move(white, "e2e4"), { ok: true });
    for (const player of [white, black]) {
      const made = await player.next("move:made");
      assert.equal(made.san, "e4");
      assert.equal(made.turn, "black");
      assert.equal(made.clock.running, "black");
      assert.equal(player.has("move:made"), false);
    }
  });

  test("checkmate: move:made arrives before match:ended", async () => {
    const { white, black } = await start();
    await move(white, "f2f3");
    await move(black, "e7e5");
    await move(white, "g2g4");
    await move(black, "d8h4");
    await until(() => white.has("match:ended"));
    const events = white.inbox.map((m) => m.event);
    assert.ok(events.lastIndexOf("move:made") < events.indexOf("match:ended"));
    const ended = await white.next("match:ended");
    assert.equal(ended.reason, "checkmate");
    assert.equal(ended.winner, "black");
    assert.equal(ended.clock.running, null);
  });

  test("resign ends the match for both", async () => {
    const { white, black } = await start();
    assert.deepEqual(await white.send("resign"), { ok: true });
    for (const player of [white, black])
      assert.equal((await player.next("match:ended")).winner, "black");
  });

  test("draw offer, decline, then accept", async () => {
    const { white, black } = await start();
    await white.send("draw:offer");
    await black.next("draw:offered");
    assert.deepEqual(await white.send("draw:accept"), { error: "no_offer" });
    await black.send("draw:decline");
    await white.next("draw:declined");
    await white.send("draw:offer");
    await black.send("draw:accept");
    assert.equal((await white.next("match:ended")).reason, "draw_agreed");
  });

  test("reconnect restores state and notifies the opponent", async () => {
    const { white, black, matchId } = await start();
    await move(white, "e2e4");
    white.socket.disconnect();
    assert.deepEqual(await black.next("opponent:disconnected"), {
      matchId,
      graceMs: RECONNECT_GRACE_MS,
    });

    const back = await connect(white.token);
    const state = await back.next("match:state");
    assert.equal(state.color, "white");
    assert.deepEqual(state.moves, ["e4"]);
    assert.deepEqual(state.lastMove, { from: "e2", to: "e4" });
    assert.deepEqual(await black.next("opponent:reconnected"), { matchId });
  });

  test("abandoned after the grace period", async () => {
    const { white, black } = await start();
    mock.timers.enable({ apis: ["setTimeout"] });
    white.socket.disconnect();
    await black.next("opponent:disconnected");
    mock.timers.tick(RECONNECT_GRACE_MS);
    const ended = await black.next("match:ended");
    assert.equal(ended.reason, "abandoned");
    assert.equal(ended.winner, "black");
  });

  test("sync returns an ended match to players only", async () => {
    const { white, black, matchId } = await start();
    await white.send("resign");
    assert.deepEqual(await black.send("match:sync", {}), { error: "no_match" });
    const state = await black.send("match:sync", { matchId });
    assert.equal(state.status, "ended");
    assert.equal(state.reason, "resign");
    const stranger = await connect();
    assert.deepEqual(await stranger.send("match:sync", { matchId }), {
      error: "no_match",
    });
  });

  test("an old tab is rejected and its disconnect is ignored", async () => {
    const { white, black } = await start();
    const newTab = await connect(white.token);
    await newTab.next("match:state");
    assert.deepEqual(await move(white, "e2e4"), { error: "stale_session" });
    white.socket.disconnect();
    await until(() => io.sockets.sockets.size === 2);
    await black.flush();
    assert.equal(black.has("opponent:disconnected"), false);
    assert.deepEqual(await move(newTab, "e2e4"), { ok: true });
  });

  test("flag timer ends the match on time", async () => {
    const { white, black } = await pair();
    const advance = fakeClock();
    await ready(white, black);
    advance(INITIAL_TIME_MS);
    const ended = await black.next("match:ended");
    assert.equal(ended.reason, "timeout");
    assert.equal(ended.winner, "black");
    assert.equal(ended.clock.white, 0);
  });

  test("a move after time expired returns time_out", async () => {
    let now = 0;
    mock.method(performance, "now", () => now);
    const { white } = await start();
    now = INITIAL_TIME_MS;
    assert.deepEqual(await move(white, "e2e4"), { error: "time_out" });
    assert.equal((await white.next("match:ended")).reason, "timeout");
  });
});
