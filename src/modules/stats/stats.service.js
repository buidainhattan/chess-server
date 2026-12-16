export const GUEST_USER_ID = "guest";

// registered with setResultSaver; players may carry `userId` (null = guest)
export const createResultSaver = (repo) => async (match) => {
  if (!match.started) return; // aborted, never played
  const { white, black } = match.players;
  const whiteUserId = white.userId ?? GUEST_USER_ID;
  const blackUserId = black.userId ?? GUEST_USER_ID;
  if (whiteUserId === GUEST_USER_ID && blackUserId === GUEST_USER_ID) return;

  await repo.insertGame({
    id: match.matchId,
    whiteUserId,
    blackUserId,
    winner: match.winner,
    reason: match.reason,
    moves: match.moves,
    whiteClockMs: Math.round(match.clock.white),
    blackClockMs: Math.round(match.clock.black),
    startedAt: match.startedAt,
    endedAt: match.endedAt,
  });
};
