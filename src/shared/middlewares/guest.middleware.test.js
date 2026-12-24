import { test } from "node:test";
import assert from "node:assert/strict";
import { createGuestMiddleware } from "./guest.middleware.js";

const connect = async (auth, token) => {
  const socket = { handshake: { headers: {}, auth: { token } } };
  await createGuestMiddleware(auth)(socket, () => {});
  return socket.data;
};
const loggedIn = { api: { getSession: async () => ({ user: { id: "u1" } }) } };

test("a logged-in socket is identified by its account", async () => {
  const data = await connect(loggedIn);
  assert.equal(data.guestId, "u1");
  assert.equal(data.userId, "u1");
});

test("a guest keeps the same id with the same token", async () => {
  const first = await connect();
  const second = await connect(undefined, first.token);
  assert.equal(second.guestId, first.guestId);
  assert.equal(second.userId, null);
});
