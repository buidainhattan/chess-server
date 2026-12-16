import { games } from "../../db/schema.js";

export const createStatsRepository = (db) => ({
  // idempotent: a repeated save of the same match is ignored
  insertGame: (game) => db.insert(games).values(game).onConflictDoNothing(),
});
