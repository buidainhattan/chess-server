import { randomUUID } from "node:crypto";

const sessions = new Map(); // token -> guestId

export const guestMiddleware = (socket, next) => {
  let token = socket.handshake.auth.token;
  let guestId = sessions.get(token);

  if (!guestId) {
    token = randomUUID();
    guestId = randomUUID();
    sessions.set(token, guestId);
  }

   socket.data = { token, guestId, userId: null }; // login will set userId later
  next();
};
