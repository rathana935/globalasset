
module.exports = function adminAuth(req, res, next) {
  const configured = process.env.ADMIN_KEY;

  if (
    !configured ||
    configured === "change-this-to-a-long-random-secret"
  ) {
    return res.status(503).json({
      error: "Admin key is not configured. Set ADMIN_KEY in the environment."
    });
  }

  const supplied = req.get("x-admin-key");

  if (!supplied || supplied !== configured) {
    return res.status(401).json({
      error: "Unauthorized"
    });
  }

  next();
};
