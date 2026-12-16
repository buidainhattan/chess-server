import { desc, eq, or, sql } from "drizzle-orm";
import { games } from "../../db/schema.js";

const involves = (userId) =>
  or(eq(games.whiteUserId, userId), eq(games.blackUserId, userId));

export const createStatsRepository = (db) => ({
  // idempotent: a repeated save of the same match is ignored
  insertGame: (game) => db.insert(games).values(game).onConflictDoNothing(),

  getRecord: async (userId) => {
    const won = sql`(${games.winner} = 'white' and ${games.whiteUserId} = ${userId}) or (${games.winner} = 'black' and ${games.blackUserId} = ${userId})`;
    const lost = sql`(${games.winner} = 'white' and ${games.blackUserId} = ${userId}) or (${games.winner} = 'black' and ${games.whiteUserId} = ${userId})`;
    const [row] = await db
      .select({
        games: sql`count(*)`.mapWith(Number),
        wins: sql`count(*) filter (where ${won})`.mapWith(Number),
        losses: sql`count(*) filter (where ${lost})`.mapWith(Number),
        draws: sql`count(*) filter (where ${games.winner} is null)`.mapWith(
          Number,
        ),
      })
      .from(games)
      .where(involves(userId));
    return row;
  },

  getHistory: (userId, { limit, offset }) =>
    db
      .select({
        id: games.id,
        whiteUserId: games.whiteUserId,
        blackUserId: games.blackUserId,
        winner: games.winner,
        reason: games.reason,
        startedAt: games.startedAt,
        endedAt: games.endedAt,
      })
      .from(games)
      .where(involves(userId))
      .orderBy(desc(games.endedAt), desc(games.id)) // id breaks ties within a second
      .limit(limit)
      .offset(offset),

  getGame: async (id) =>
    (await db.select().from(games).where(eq(games.id, id)))[0] ?? null,
});
