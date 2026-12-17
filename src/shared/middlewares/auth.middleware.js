export const authenticate = (req, res) =>
  res.status(401).json({ error: "unauthorized" });
