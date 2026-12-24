import http from "node:http";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { guestMiddleware } from "./shared/middlewares/guest.middleware.js";
import { registerMatchmakingHandlers } from "./modules/matchmaking/matchmaking.socket.js";
import {
  registerMatchEndNotifier,
  registerMatchHandlers,
} from "./modules/match/match.socket.js";
import { createStatsRouter } from "./modules/stats/stats.route.js";

export const createServer = ({ statsReader, authenticate, authHandler } = {}) => {
  const app = createApp({ authHandler });
  if (statsReader) app.use(createStatsRouter(statsReader, { authenticate }));
  const server = http.createServer(app);
  const io = new Server(server);

  io.use(guestMiddleware);
  registerMatchEndNotifier(io);
  io.on("connection", (socket) => {
    const { token, guestId } = socket.data;
    socket.emit("session", { token, guestId });
    registerMatchmakingHandlers(io, socket);
    registerMatchHandlers(io, socket);
  });

  return { server, io };
};
