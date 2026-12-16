import { Chess } from "chess.js";

export const INITIAL_TIME_MS = 10 * 60_000; // 10+0

const matches = new Map(); // matchId -> match
const byGuest = new Map(); // guestId -> matchId, only while the match is active

export const create = ({ matchId, white, black }) => {
  const match = {
    matchId,
    players: { white, black }, // { guestId, socketId }
    game: new Chess(), // source of truth for fen, turn, legality
    moves: [], // SAN history
    lastMove: null, // { from, to }
    captured: { white: [], black: [] }, // pieces each color has taken
    ready: { white: false, black: false },
    started: false,
    clock: { white: INITIAL_TIME_MS, black: INITIAL_TIME_MS }, // ms left
    turnStartedAt: null, // performance.now() when the running turn began
    startedAt: null, // Date
    endedAt: null, // Date
    status: "active", // "active" | "ended"
    winner: null, // "white" | "black" | null (null = draw, check status)
    reason: null, // "checkmate" | "resign" | "abandoned" | "draw_agreed" | ...
    drawOffer: null, // "white" | "black" | null
  };
  matches.set(matchId, match);
  byGuest.set(white.guestId, matchId);
  byGuest.set(black.guestId, matchId);
  return match;
};

export const get = (matchId) => matches.get(matchId);

export const getByGuest = (guestId) => {
  const matchId = byGuest.get(guestId);
  return matchId ? matches.get(matchId) : undefined;
};

export const setSocketId = (match, color, socketId) => {
  match.players[color].socketId = socketId;
};

// frees both players to requeue, keeps the record so a late client can still read the result
export const release = (match) => {
  byGuest.delete(match.players.white.guestId);
  byGuest.delete(match.players.black.guestId);
};

export const remove = (matchId) => matches.delete(matchId);
