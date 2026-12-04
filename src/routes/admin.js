
const router = require("express").Router();
const auth = require("../middleware/adminAuth");
const market = require("../services/marketData");
const { getPool } = require("../services/db");

router.use(auth);

// Admin dashboard statistics
router.get("/stats", async (req, res) => {
  const pool = getPool();

  let database = "not configured";
  let feedbackCount = 0;

  if (pool) {
    try {
      const result = await pool.query(
        "SELECT COUNT(*)::int AS count FROM feedback"
      );

      feedbackCount = result.rows[0].count;
      database = "connected";
    } catch (error) {
      database = "schema not initialized";
    }
  }

  res.json({
    app: "GlobalAsset",
    database,
    feedbackCount,
    providers: market.providers(),
    serverTime: new Date().toISOString()
  });
});

// Clear market data cache
router.post("/cache/clear", (req, res) => {
  market.clearCache();

  res.json({
    ok: true,
    message: "Market cache cleared."
  });
});

module.exports = router;
