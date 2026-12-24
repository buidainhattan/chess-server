import { test } from "node:test";
import assert from "node:assert/strict";
import { createAuthenticate } from "./auth.middleware.js";

const run = async (getSession) => {
  const out = { status: null, body: null, nextArgs: null };
  const req = { headers: {} };
  const res = {
    status(code) {
      out.status = code;
      return this;
    },
    json(body) {
      out.body = body;
      return this;
    },
  };
  await createAuthenticate({ api: { getSession } })(req, res, (...args) => {
    out.nextArgs = args;
  });
  return { req, ...out };
};

test("sets req.userId from the session", async () => {
  const r = await run(async () => ({ user: { id: "u1" } }));
  assert.equal(r.req.userId, "u1");
  assert.deepEqual(r.nextArgs, []);
});

test("401 without a session", async () => {
  const r = await run(async () => null);
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: "unauthorized" });
  assert.equal(r.nextArgs, null);
});

test("passes errors to next", async () => {
  const err = new Error("db down");
  const r = await run(async () => {
    throw err;
  });
  assert.deepEqual(r.nextArgs, [err]);
});
