import express from "express";

const app = express();

app.use(express.json());
if (process.env.NODE_ENV === "development") {
  app.use("/dev", express.static("dev"));
}
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

export default app;
