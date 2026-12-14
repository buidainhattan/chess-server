import * as service from "./match.service.js";

const sockets = (match) => [
  match.players.white.socketId,
  match.players.black.socketId,
];

const opponentSocketId = (match, guestId) => {
  const { white, black } = match.players;
  return (white.guestId === guestId ? black : white).socketId;
};

const turnOf = (match) => (match.game.turn() === "w" ? "white" : "black");

const reply = (ack, res) => {
  if (typeof ack === "function")
    ack(res.error ? { error: res.error } : { ok: true });
};

const stateFor = (match, guestId) => ({
  matchId: match.matchId,
  started: match.started,
  opponentReady:
    match.ready[
      service.colorOf(match, guestId) === "white" ? "black" : "white"
    ],
  readyRemainingMs: service.readyRemainingMs(match),
  color: service.colorOf(match, guestId),
  fen: match.game.fen(),
  turn: turnOf(match),
  moves: match.moves,
  lastMove: match.lastMove,
  captured: match.captured,
  drawOffer: match.drawOffer,
  status: match.status,
  winner: match.winner,
  reason: match.reason,
  clock: service.clockOf(match),
  opponentGraceMs: service.opponentGraceMs(match, guestId),
});

// call once, outside the connection handler
export const registerMatchEndNotifier = (io) => {
  service.setEndListener((match) => {
    io.to(sockets(match)).emit("match:ended", {
      matchId: match.matchId,
      winner: match.winner,
      reason: match.reason,
      clock: service.clockOf(match),
    });
  });
};

export const registerMatchHandlers = (io, socket) => {
  const { guestId } = socket.data;

  // resync after a reconnect (also cancels the 20s grace timer)
  const resumed = service.handleReconnect(guestId, socket.id);
  if (resumed) {
    socket.emit("match:state", stateFor(resumed, guestId));
    io.to(opponentSocketId(resumed, guestId)).emit("opponent:reconnected", {
      matchId: resumed.matchId,
    });
  }

  socket.on("disconnect", () => {
    const match = service.handleDisconnect(guestId, socket.id);
    if (!match) return; // no active match, or a stale tab
    io.to(opponentSocketId(match, guestId)).emit("opponent:disconnected", {
      matchId: match.matchId,
      graceMs: service.RECONNECT_GRACE_MS,
    });
  });

  // reject actions from a tab that no longer owns the seat
  const act = (ack, action) =>
    reply(
      ack,
      service.isStale(guestId, socket.id)
        ? { error: "stale_session" }
        : action(),
    );

  socket.on("match:ready", (ack) =>
    act(ack, () => {
      const res = service.markReady(guestId);
      if (res.error) return res;
      const { match, justStarted } = res;
      if (justStarted)
        io.to(sockets(match)).emit("match:start", {
          matchId: match.matchId,
          clock: service.clockOf(match),
        });
      else if (!match.started)
        socket.emit("match:waiting", {
          matchId: match.matchId,
          clock: service.clockOf(match),
          remainingMs: service.readyRemainingMs(match),
        });
      return res;
    }),
  );

  socket.on("match:sync", (payload, ack) => {
    if (typeof ack !== "function") return;
    const match = service.getForSync(guestId, payload?.matchId);
    ack(match ? stateFor(match, guestId) : { error: "no_match" });
  });

  socket.on("move", (payload, ack) =>
    act(ack, () => {
      const res = service.makeMove(guestId, payload ?? {});
      if (!res.error) {
        const { match, san, from, to, promotion } = res;
        io.to(sockets(match)).emit("move:made", {
          matchId: match.matchId,
          san,
          from,
          to,
          promotion,
          fen: match.game.fen(),
          turn: turnOf(match),
          clock: service.clockOf(match),
        });
      }
      return res;
    }),
  );

  socket.on("resign", (ack) => act(ack, () => service.resign(guestId)));

  socket.on("draw:offer", (ack) =>
    act(ack, () => {
      const res = service.offerDraw(guestId);
      if (!res.error)
        io.to(opponentSocketId(res.match, guestId)).emit("draw:offered");
      return res;
    }),
  );

  socket.on("draw:accept", (ack) =>
    act(ack, () => service.acceptDraw(guestId)),
  );

  socket.on("draw:decline", (ack) =>
    act(ack, () => {
      const res = service.declineDraw(guestId);
      if (!res.error)
        io.to(opponentSocketId(res.match, guestId)).emit("draw:declined");
      return res;
    }),
  );
};
