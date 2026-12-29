import { test } from "node:test";
import assert from "node:assert/strict";
import { io as connectClient } from "socket.io-client";
import { createServer } from "./server.js";

test("socket origin check", async (t) => {
  const { server, io } = createServer({ allowedOrigins: ["http://good.test"] });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => io.close());

  const canConnect = (origin) =>
    new Promise((resolve) => {
      const socket = connectClient(
        `http://localhost:${server.address().port}`,
        {
          transports: ["websocket"],
          reconnection: false,
          extraHeaders: origin ? { origin } : {},
        },
      );
      const done = (ok) => {
        socket.close();
        resolve(ok);
      };
      socket.on("connect", () => done(true));
      socket.on("connect_error", () => done(false));
    });

  assert.equal(await canConnect("http://good.test"), true);
  assert.equal(await canConnect(), true);
  assert.equal(await canConnect("http://evil.test"), false);
});

test("http cors headers", async (t) => {
  const { server, io } = createServer({ allowedOrigins: ["http://good.test"] });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => io.close());

  const url = `http://localhost:${server.address().port}/health`;

  for (const method of ["GET", "OPTIONS"]) {
    const good = await fetch(url, {
      method,
      headers: { origin: "http://good.test" },
    });
    assert.equal(
      good.headers.get("access-control-allow-origin"),
      "http://good.test",
    );
    assert.equal(good.headers.get("access-control-allow-credentials"), "true");

    const evil = await fetch(url, {
      method,
      headers: { origin: "http://evil.test" },
    });
    assert.equal(evil.headers.get("access-control-allow-origin"), null);
  }
});
