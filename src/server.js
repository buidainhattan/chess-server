import http from "node:http";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { registerMatchmakingHandlers } from "./modules/matchmaking/matchmaking.socket.js";
import {
  registerMatchEndNotifier,
  registerMatchHandlers,
} from "./modules/match/match.socket.js";
import { createStatsRouter } from "./modules/stats/stats.route.js";
import { createGuestMiddleware } from "./shared/middlewares/guest.middleware.js";

export const createServer = ({
  statsReader,
  authenticate,
  authHandler,
  auth,
  allowedOrigins = [],
} = {}) => {
  const app = createApp({ authHandler, allowedOrigins });
  if (statsReader) app.use(createStatsRouter(statsReader, { authenticate }));
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: allowedOrigins, credentials: true },
    allowRequest: (req, callback) => {
      const { origin } = req.headers;
      callback(null, !origin || allowedOrigins.includes(origin));
    },
  });

  io.use(createGuestMiddleware(auth));
  registerMatchEndNotifier(io);
  io.on("connection", (socket) => {
    const { token, guestId } = socket.data;
    socket.emit("session", { token, guestId });
    registerMatchmakingHandlers(io, socket);
    registerMatchHandlers(io, socket);
  });

  return { server, io };
};
