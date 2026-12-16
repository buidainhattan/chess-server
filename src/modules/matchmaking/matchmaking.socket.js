import * as service from "./matchmaking.service.js";
import { createMatch } from "../match/match.service.js";

export const registerMatchmakingHandlers = (io, socket) => {
  const { guestId, userId } = socket.data;
  const leave = () => service.leaveQueue(guestId, socket.id);

  socket.on("queue:join", () => {
    const result = service.joinQueue(guestId, socket.id, userId);
    if (!result) return;
    if (result.error)
      return socket.emit("queue:error", { error: result.error });

    createMatch(result);
    const { matchId, white, black } = result;
    io.to(white.socketId).emit("match:found", { matchId, color: "white" });
    io.to(black.socketId).emit("match:found", { matchId, color: "black" });
  });

  socket.on("queue:leave", leave);
  socket.on("disconnect", leave);
};
