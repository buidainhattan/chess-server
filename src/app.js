import express from "express";
import cors from "cors";

export const createApp = ({ authHandler, allowedOrigins = [] } = {}) => {
  const app = express();
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  if (authHandler) app.all("/api/auth/*splat", authHandler);
  if (process.env.NODE_ENV === "development") {
    app.use("/dev", express.static("dev"));
  }
  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });
  return app;
};
