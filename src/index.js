import { createServer } from "./server.js";
import { createDb } from "./db/index.js";
import { setResultSaver } from "./modules/match/match.service.js";
import { createStatsRepository } from "./modules/stats/stats.repository.js";
import {
  createResultSaver,
  createStatsReader,
} from "./modules/stats/stats.service.js";
import { authenticate } from "./shared/middlewares/auth.middleware.js";

const { db } = createDb();
const statsRepo = createStatsRepository(db);
setResultSaver(createResultSaver(createStatsRepository(db)));

const { server } = createServer({
  statsReader: createStatsReader(statsRepo),
  authenticate,
});
server.listen(3000, () => console.log("Server is running on port 3000"));
