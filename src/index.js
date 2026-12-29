import { createServer } from "./server.js";
import { createDb } from "./db/index.js";
import { setResultSaver } from "./modules/match/match.service.js";
import { createStatsRepository } from "./modules/stats/stats.repository.js";
import {
  createResultSaver,
  createStatsReader,
} from "./modules/stats/stats.service.js";
import { toNodeHandler } from "better-auth/node";
import { createAuth } from "./modules/auth/auth.js";
import { createAuthenticate } from "./shared/middlewares/auth.middleware.js";

const { db } = createDb();
const statsRepo = createStatsRepository(db);
setResultSaver(createResultSaver(statsRepo));

const allowedOrigins = [
  new URL(process.env.BETTER_AUTH_URL).origin,
  ...(process.env.ALLOWED_ORIGINS?.split(",")
    .map((o) => o.trim())
    .filter(Boolean) ?? []),
];
const auth = createAuth(db, { trustedOrigins: allowedOrigins });
const { server } = createServer({
  statsReader: createStatsReader(statsRepo),
  authenticate: createAuthenticate(auth),
  authHandler: toNodeHandler(auth),
  auth: auth,
  allowedOrigins: allowedOrigins,
});
server.listen(3000, () => console.log("Server is running on port 3000"));
