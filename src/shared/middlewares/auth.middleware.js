import { fromNodeHeaders } from "better-auth/node";

export const createAuthenticate = (auth) => async (req, res, next) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!session) return res.status(401).json({ error: "unauthorized" });
    req.userId = session.user.id;
    next();
  } catch (err) {
    next(err);
  }
};
