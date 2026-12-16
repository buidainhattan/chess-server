import { createServer } from "./server.js";
import { createDb } from "./db/index.js";
import { setResultSaver } from "./modules/match/match.service.js";
import { createStatsRepository } from "./modules/stats/stats.repository.js";
import { createResultSaver } from "./modules/stats/stats.service.js";

const { db } = createDb();
setResultSaver(createResultSaver(createStatsRepository(db)));

const { server } = createServer();
server.listen(3000, () => console.log("Server is running on port 3000"));
