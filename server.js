require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const path = require("path");

const marketRoutes = require("./src/routes/market");
const adminRoutes = require("./src/routes/admin");
const { initDb } = require("./src/services/db");

const app = express();
// Render runs this service behind one trusted reverse proxy. This lets
// Express read the forwarded client IP for rate limiting.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

// Permit the public GitHub Pages frontend to call this API.
// Add other trusted frontend origins as needed; do not use "*" for a public API.
const allowedOrigins = new Set([
  "https://rathana935.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

app.disable("x-powered-by");

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-key");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(helmet({
  contentSecurityPolicy: false
}));

app.use(compression());
app.use(express.json({ limit: "30kb" }));

// API rate limiting
app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    app: process.env.APP_NAME || "GlobalAsset",
    timestamp: new Date().toISOString()
  });
});

// API routes
app.use("/api/market", marketRoutes);
app.use("/api/admin", adminRoutes);

// Admin dashboard
app.use("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// Public frontend
app.use(express.static(path.join(__dirname, "public")));

// Homepage fallback
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Initialize database and start server
initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`GlobalAsset running on http://localhost:${PORT}`);
    });
  })
  .catch(err => {
    console.error("Database initialization warning:", err.message);

    app.listen(PORT, () => {
      console.log(
        `GlobalAsset running on http://localhost:${PORT} (database unavailable)`
      );
    });
  });
