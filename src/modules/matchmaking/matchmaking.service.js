import { randomUUID } from "node:crypto";
import * as repo from "./matchmaking.repository.js";
import { getMatchByGuest } from "../match/match.service.js";

export const joinQueue = (guestId, socketId, userId = null) => {
  if (getMatchByGuest(guestId)) return { error: "in_match" };
  repo.add(guestId, socketId, userId);
  const pair = repo.takePair();
  if (!pair) return null;

  const [white, black] = pair;
  return { matchId: randomUUID(), white, black };
};

// only the socket that owns the queue entry can remove it
export const leaveQueue = (guestId, socketId) => {
  if (repo.getSocketId(guestId) === socketId) repo.remove(guestId);
};
