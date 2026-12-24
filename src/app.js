import express from "express";

export const createApp = ({ authHandler } = {}) => {
  const app = express();
  if (authHandler) app.all("/api/auth/*splat", authHandler);
  app.use(express.json());
  if (process.env.NODE_ENV === "development") {
    app.use("/dev", express.static("dev"));
  }
  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });
  return app;
};
