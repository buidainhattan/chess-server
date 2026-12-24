import { randomUUID } from "node:crypto";
import { fromNodeHeaders } from "better-auth/node";

const sessions = new Map(); // token -> guestId

export const createGuestMiddleware = (auth) => async (socket, next) => {
  try {
    const session = await auth?.api.getSession({
      headers: fromNodeHeaders(socket.handshake.headers),
    });
    const userId = session?.user.id ?? null;

    let token = socket.handshake.auth.token;
    let guestId = sessions.get(token);
    if (!guestId) {
      token = randomUUID();
      guestId = randomUUID();
      sessions.set(token, guestId);
    }

    // logged in: the account is the player identity
    socket.data = { token, guestId: userId ?? guestId, userId };
    next();
  } catch (err) {
    next(err);
  }
};
