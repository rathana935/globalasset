"use strict";

const CACHE_TTL = 3 * 60 * 1000;
const cache = new Map();
const SUPPORTED_CHAINS = {
  SOL: "Solana",
  BNB: "BNB Chain",
  ETH: "Ethereum",
  BASE: "Base",
  STABLE: "Stable",
  RHC: "Robinhood Chain"
};

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function status() {
  return {
    provider: "DexData",
    configured: Boolean(process.env.DEXDATA_API_KEY),
    supportedChains: Object.entries(SUPPORTED_CHAINS).map(([id, name]) => ({ id, name })),
    message: process.env.DEXDATA_API_KEY
      ? "DexData credentials are configured. Enter a token mint or contract address to load holder analytics."
      : "Add DEXDATA_API_KEY to the Render service environment to enable holder analytics."
  };
}

async function getHolders(chainValue, mintValue) {
  const chain = String(chainValue || "").trim().toUpperCase();
  const mint = String(mintValue || "").trim();
  if (!SUPPORTED_CHAINS[chain]) {
    throw httpError("Unsupported network. Choose Solana, BNB Chain, Ethereum, Base, Stable or Robinhood Chain.", 400);
  }
  if (!mint || mint.length > 128 || !/^[a-zA-Z0-9]+$/.test(mint)) {
    throw httpError("Enter a valid token mint or contract address.", 400);
  }
  const apiKey = process.env.DEXDATA_API_KEY;
  if (!apiKey) {
    throw httpError("On-chain analytics is not configured. Add DEXDATA_API_KEY in Render environment variables.", 503);
  }

  const cacheKey = "holders:" + chain + ":" + mint.toLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;

  const url = "https://api.dexdata.io/api/external/token-analysis/holders/" +
    encodeURIComponent(chain) + "/" + encodeURIComponent(mint);
  const response = await fetch(url, {
    headers: { "x-dex-data-key": apiKey, "Accept": "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = payload.error || (
      response.status === 401 ? "DexData rejected the API key. Check DEXDATA_API_KEY in Render." :
      response.status === 403 ? "DexData access is forbidden. Check your developer-console account details." :
      response.status === 429 ? "DexData rate limit reached. Wait before trying again." :
      "DexData returned HTTP " + response.status
    );
    throw httpError(message, response.status === 400 ? 400 : response.status === 401 || response.status === 403 ? 502 : response.status === 429 ? 429 : 503);
  }

  if (!payload || typeof payload !== "object" || !("count" in payload)) {
    throw httpError("DexData returned an unexpected holder analytics response.", 502);
  }

  const result = {
    provider: "DexData",
    network: SUPPORTED_CHAINS[chain],
    chain,
    mint,
    count: payload.count ?? null,
    origin: payload.origin ?? null,
    change: payload.change ?? null,
    updatedAt: new Date().toISOString(),
    note: "Holder count represents the provider's indexed wallet count. It is not a ranked list of wallet addresses or proof of unique beneficial owners."
  };
  cache.set(cacheKey, { at: Date.now(), value: result });
  return result;
}

module.exports = { getHolders, status };
