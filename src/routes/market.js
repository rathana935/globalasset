
const router = require("express").Router();
const market = require("../services/marketData");

// Get all market assets
router.get("/assets", async (req, res) => {
  try {
    const assets = await market.getAssetList();

    const quoteTimes = assets
      .map(asset => asset.updatedAt ? Date.parse(asset.updatedAt) : NaN)
      .filter(Number.isFinite);
    res.json({
      assets,
      providers: market.providers(),
      checkedAt: new Date().toISOString(),
      latestQuoteAt: quoteTimes.length ? new Date(Math.max(...quoteTimes)).toISOString() : null,
      note: "Checked at request time. Each asset has its own provider timestamp; quote timing and delays vary by source."
    });
  } catch (error) {
    res.status(502).json({
      error: error.message
    });
  }
});

// Get one asset quote
router.get("/quote/:id", async (req, res) => {
  try {
    const asset = market.symbols.find(
      item => item.id === req.params.id
    );

    if (!asset) {
      return res.status(404).json({
        error: "Unknown asset"
      });
    }

    const list = await market.getAssetList();
    const found = list.find(item => item.id === asset.id);

    if (!found) {
      return res.status(404).json({
        error: "Quote unavailable"
      });
    }

    res.json(found);
  } catch (error) {
    res.status(502).json({
      error: error.message
    });
  }
});

// Get historical market data. Only symbols in the server-side catalogue are accepted.
router.get("/history/:symbol", async (req, res) => {
  try {
    const requested = String(req.params.symbol || "").toLowerCase();
    const asset = market.historySymbols.find(item =>
      item.symbol.toLowerCase() === requested ||
      item.id.toLowerCase() === requested
    );

    if (!asset) {
      return res.status(400).json({
        error: "Unsupported history symbol. Choose a supported asset from the market catalogue."
      });
    }

    const allowedIntervals = new Set([
      "1min", "5min", "15min", "30min", "1h", "1day", "1week", "1month"
    ]);
    const requestedInterval = String(req.query.interval || "1day");
    const interval = allowedIntervals.has(requestedInterval)
      ? requestedInterval
      : "1day";

    const requestedSize = Number.parseInt(req.query.outputsize, 10);
    const size = Number.isFinite(requestedSize)
      ? Math.min(500, Math.max(5, requestedSize))
      : 30;

    const history = await market.getHistory(asset.symbol, interval, size);

    res.json({
      id: asset.id,
      symbol: asset.symbol,
      interval: history.interval || interval,
      values: history.values,
      source: history.source,
      warning: history.warning || null,
      updatedAt: history.updatedAt || null,
      isStale: Boolean(history.isStale),
      observations: history.values.length
    });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

// Currency converter
router.get("/convert", async (req, res) => {
  try {
    const amount = Number(req.query.amount);
    const from = String(req.query.from || "USD").toUpperCase();
    const to = String(req.query.to || "KHR").toUpperCase();

    if (
      !Number.isFinite(amount) ||
      amount < 0 ||
      !/^[A-Z]{3}$/.test(from) ||
      !/^[A-Z]{3}$/.test(to)
    ) {
      return res.status(400).json({
        error: "Enter a valid amount and three-letter currency codes."
      });
    }

    const result = await market.convert(amount, from, to);
    res.json(result);
  } catch (error) {
    res.status(502).json({
      error: error.message
    });
  }
});

// Latest market news
router.get("/news", async (req, res) => {
  try {
    res.json({
      articles: await market.getNews(req.query.category)
    });
  } catch (error) {
    res.status(503).json({
      articles: [],
      error: error.message
    });
  }
});

// Data provider status
router.get("/providers", (req, res) => {
  res.json(market.providers());
});

module.exports = router;
