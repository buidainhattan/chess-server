import * as repo from "./match.repository.js";

export const READY_TIMEOUT_MS = 10_000;
export const RECONNECT_GRACE_MS = 20_000;
export const MATCH_RETENTION_MS = 5 * 60_000;

const readyTimers = new Map(); // matchId -> { timer, deadline }
const flagTimers = new Map(); // matchId -> timeout for the side to move

const timers = new Map(); // guestId -> grace-period timeout
let onEnd = () => {};

// socket layer registers this to emit match:ended (also fires on timer expiry)
export const setEndListener = (fn) => {
  onEnd = fn;
};

let saveResult = () => {};

// statistics will register here; receives every ended match, including aborted ones
export const setResultSaver = (fn) => {
  saveResult = fn;
};

const opponent = (color) => (color === "white" ? "black" : "white");
export const colorOf = (match, guestId) =>
  match.players.white.guestId === guestId ? "white" : "black";

// only active matches are indexed by guest, so this never returns an ended one
const find = (guestId) => {
  const match = repo.getByGuest(guestId);
  return match ? { match, color: colorOf(match, guestId) } : null;
};

const clearTimer = (guestId) => {
  clearTimeout(timers.get(guestId)?.timer);
  timers.delete(guestId);
};

const clearReadyTimer = (matchId) => {
  clearTimeout(readyTimers.get(matchId)?.timer);
  readyTimers.delete(matchId);
};

const clearFlagTimer = (matchId) => {
  clearTimeout(flagTimers.get(matchId));
  flagTimers.delete(matchId);
};

const turnColor = (match) => (match.game.turn() === "w" ? "white" : "black");

const timeLeft = (match, color) => {
  const running =
    match.started && match.status === "active" && turnColor(match) === color;
  const elapsed = running ? performance.now() - match.turnStartedAt : 0;
  return Math.max(0, match.clock[color] - elapsed);
};

// a lone king, or king + one bishop/knight, can't win on time
const canMate = (game, color) => {
  const pieces = game
    .board()
    .flat()
    .filter((p) => p && p.color === color[0] && p.type !== "k");
  return pieces.length > 1 || pieces.some((p) => "prq".includes(p.type));
};

// ends the match if the side to move has no time left
const flagIfExpired = (match) => {
  const color = turnColor(match);
  if (timeLeft(match, color) > 0) return false;
  const winner = opponent(color);
  endMatch(match, canMate(match.game, winner) ? winner : null, "timeout");
  return true;
};

const scheduleFlag = (match) => {
  clearFlagTimer(match.matchId);
  const timer = setTimeout(
    () => {
      // timers can fire slightly early, so check again
      if (!flagIfExpired(match)) scheduleFlag(match);
    },
    Math.ceil(timeLeft(match, turnColor(match))),
  );
  timer.unref();
  flagTimers.set(match.matchId, timer);
};

const findStarted = (guestId) => {
  const found = find(guestId);
  if (!found) return { error: "no_match" };
  if (!found.match.started) return { error: "not_started" };
  return flagIfExpired(found.match) ? { error: "time_out" } : found;
};

const endMatch = (match, winner, reason) => {
  if (match.started) {
    const turn = turnColor(match);
    match.clock[turn] = timeLeft(match, turn); // freeze before status changes
  }

  match.status = "ended";
  match.endedAt = new Date();
  match.winner = winner;
  match.reason = reason;
  match.drawOffer = null;
  clearTimer(match.players.white.guestId);
  clearTimer(match.players.black.guestId);
  clearReadyTimer(match.matchId);
  clearFlagTimer(match.matchId);
  repo.release(match);
  setTimeout(() => repo.remove(match.matchId), MATCH_RETENTION_MS).unref();
  // defer so a move's `move:made` is emitted before `match:ended`
  queueMicrotask(() => onEnd(match));

  // runs after onEnd; a failed save (sync or async) must not crash the server
  Promise.resolve()
    .then(() => saveResult(match))
    .catch((err) => console.error("save result failed", match.matchId, err));
};

export const createMatch = (matchFound) => {
  const match = repo.create(matchFound);
  const timer = setTimeout(
    () => endMatch(match, null, "aborted"),
    READY_TIMEOUT_MS,
  );
  timer.unref();
  readyTimers.set(match.matchId, {
    timer,
    deadline: Date.now() + READY_TIMEOUT_MS,
  });
  return match;
};

export const markReady = (guestId) => {
  const found = find(guestId);
  if (!found) return { error: "no_match" };
  const { match, color } = found;
  if (match.started) return { match, justStarted: false };

  match.ready[color] = true;
  const justStarted = match.ready.white && match.ready.black;
  if (justStarted) {
    match.startedAt = new Date();
    match.turnStartedAt = performance.now();
    scheduleFlag(match);
    match.started = true;
    clearReadyTimer(match.matchId);
  }
  return { match, justStarted };
};

export const readyRemainingMs = (match) => {
  const pending = readyTimers.get(match.matchId);
  return pending ? Math.max(0, pending.deadline - Date.now()) : null;
};

export const getMatchByGuest = repo.getByGuest;

export const makeMove = (guestId, { from, to, promotion } = {}) => {
  const found = findStarted(guestId);
  if (found.error) return found;
  const { match, color } = found;
  const { game } = match;

  if (game.turn() !== color[0]) return { error: "not_your_turn" };

  const left = timeLeft(match, color); // read before the turn flips
  let move;
  try {
    move = game.move({ from, to, promotion }); // chess.js throws on illegal moves
  } catch {
    return { error: "illegal_move" };
  }
  match.clock[color] = left;
  match.turnStartedAt = performance.now();
  match.moves.push(move.san);
  match.lastMove = { from: move.from, to: move.to };
  if (move.captured) match.captured[color].push(move.captured);
  match.drawOffer = null;

  if (game.isCheckmate()) endMatch(match, color, "checkmate");
  else if (game.isStalemate()) endMatch(match, null, "stalemate");
  else if (game.isInsufficientMaterial())
    endMatch(match, null, "insufficient_material");
  else if (game.isThreefoldRepetition()) endMatch(match, null, "repetition");
  else if (game.isDrawByFiftyMoves()) endMatch(match, null, "fifty_move");

  if (match.status === "active") scheduleFlag(match);

  const san = move.san;
  return { match, san, from, to, promotion };
};

export const resign = (guestId) => {
  const found = findStarted(guestId);
  if (found.error) return found;
  endMatch(found.match, opponent(found.color), "resign");
  return { match: found.match };
};

export const offerDraw = (guestId) => {
  const found = findStarted(guestId);
  if (found.error) return found;
  if (found.match.drawOffer) return { error: "offer_pending" };
  found.match.drawOffer = found.color;
  return { match: found.match };
};

export const acceptDraw = (guestId) => {
  const found = findStarted(guestId);
  if (found.error) return found;
  const { match, color } = found;
  if (!match.drawOffer || match.drawOffer === color)
    return { error: "no_offer" };
  endMatch(match, null, "draw_agreed");
  return { match };
};

export const declineDraw = (guestId) => {
  const found = findStarted(guestId);
  if (found.error) return found;
  const { match, color } = found;
  if (!match.drawOffer || match.drawOffer === color)
    return { error: "no_offer" };
  match.drawOffer = null;
  return { match };
};

// start the grace period; only the socket that currently owns the seat counts
export const handleDisconnect = (guestId, socketId) => {
  const found = find(guestId);
  if (!found) return null;
  const { match, color } = found;
  if (match.players[color].socketId !== socketId) return null; // stale tab
  if (!match.started) {
    match.ready[color] = false;
    return null; // only the ready timeout applies
  }

  clearTimer(guestId);
  const timer = setTimeout(() => {
    timers.delete(guestId);
    endMatch(match, opponent(color), "abandoned");
  }, RECONNECT_GRACE_MS);
  timer.unref(); // don't keep the process (or tests) alive
  timers.set(guestId, { timer, deadline: Date.now() + RECONNECT_GRACE_MS });
  return match;
};

// call on every new connection; returns the active match so the client can resync
export const handleReconnect = (guestId, socketId) => {
  const found = find(guestId);
  if (!found) return null;
  clearTimer(guestId);
  repo.setSocketId(found.match, found.color, socketId);
  if (!found.match.started) found.match.ready[found.color] = false;
  return found.match;
};

// true if another tab/connection has taken over this player's seat
export const isStale = (guestId, socketId) => {
  const found = find(guestId);
  return !!found && found.match.players[found.color].socketId !== socketId;
};

// with matchId: that match, even if ended. without: the active one. players only
export const getForSync = (guestId, matchId) => {
  const match = matchId ? repo.get(matchId) : repo.getByGuest(guestId);
  const isPlayer =
    match && Object.values(match.players).some((p) => p.guestId === guestId);
  return isPlayer ? match : null;
};

// time left for a disconnected opponent, null if connected or match is over
export const opponentGraceMs = (match, guestId) => {
  if (match.status !== "active") return null;
  const color = opponent(colorOf(match, guestId));
  const pending = timers.get(match.players[color].guestId);
  return pending ? Math.max(0, pending.deadline - Date.now()) : null;
};

export const clockOf = (match) => ({
  white: Math.round(timeLeft(match, "white")),
  black: Math.round(timeLeft(match, "black")),
  running: match.started && match.status === "active" ? turnColor(match) : null,
});
