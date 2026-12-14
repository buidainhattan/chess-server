import http from "node:http";
import { Server } from "socket.io";
import app from "./app.js";
import { guestMiddleware } from "./shared/middlewares/guest.middleware.js";
import { registerMatchmakingHandlers } from "./modules/matchmaking/matchmaking.socket.js";
import {
  registerMatchEndNotifier,
  registerMatchHandlers,
} from "./modules/match/match.socket.js";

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

console.log("Server is running on port 3000");

server.listen(3000);
