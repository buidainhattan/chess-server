import { Router } from "express";

// non-numeric or missing -> undefined, so the reader falls back to its defaults
const toInt = (v) =>
  typeof v === "string" && /^\d+$/.test(v) ? Number(v) : undefined;
const paging = (q) => ({ limit: toInt(q.limit), offset: toInt(q.offset) });

export const createStatsRouter = (reader, { authenticate }) => {
  const router = Router();

  router.get("/me/record", authenticate, (req, res, next) =>
    reader
      .getRecord(req.userId)
      .then((r) => res.json(r))
      .catch(next),
  );
  router.get("/me/history", authenticate, (req, res, next) =>
    reader
      .getHistory(req.userId, paging(req.query))
      .then((r) => res.json(r))
      .catch(next),
  );

  router.get("/users/:id/record", (req, res, next) =>
    reader
      .getRecord(req.params.id)
      .then((r) => res.json(r))
      .catch(next),
  );
  router.get("/users/:id/history", (req, res, next) =>
    reader
      .getHistory(req.params.id, paging(req.query))
      .then((r) => res.json(r))
      .catch(next),
  );

  router.get("/games/:id", (req, res, next) =>
    reader
      .getGame(req.params.id)
      .then((g) =>
        g ? res.json(g) : res.status(404).json({ error: "not_found" }),
      )
      .catch(next),
  );

  return router;
};
