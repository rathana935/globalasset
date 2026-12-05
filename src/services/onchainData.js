"use strict";

const CACHE_TTL = 3 * 60 * 1000;
const cache = new Map();
const SUPPORTED_CHAINS = {
  SOL: "Solana", BNB: "BNB Chain", ETH: "Ethereum", BASE: "Base",
  STABLE: "Stable", RHC: "Robinhood Chain"
};
function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}
function status() {
  const configured = Boolean(String(process.env.DEXDATA_API_KEY || "").trim());
  return {
    provider: "DexData",
    configured,
    status: configured ? "configured" : "missing_key",
    supportedChains: Object.entries(SUPPORTED_CHAINS).map(([id, name]) => ({ id, name })),
    message: configured
      ? "DexData API key is present. Enter a token mint or contract address to request holder analytics."
      : "DexData is not connected yet. Add DEXDATA_API_KEY in the Render service environment."
  };
}
async function getHolders(chainValue, mintValue) {
  const chain = String(chainValue || "").trim().toUpperCase();
  const mint = String(mintValue || "").trim();
  if (!SUPPORTED_CHAINS[chain]) throw httpError("Unsupported network. Choose a network listed in the selector.", 400);
  if (!mint || mint.length > 128 || !/^[a-zA-Z0-9]+$/.test(mint)) throw httpError("Enter a valid token mint or contract address.", 400);
  const apiKey = String(process.env.DEXDATA_API_KEY || "").trim();
  if (!apiKey) throw httpError("DexData is not configured. Add DEXDATA_API_KEY in Render environment variables.", 503);
  const cacheKey = "holders:" + chain + ":" + mint;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;
  const url = "https://api.dexdata.io/api/external/token-analysis/holders/" + encodeURIComponent(chain) + "/" + encodeURIComponent(mint);
  let response;
  try {
    response = await fetch(url, {
      headers: { "x-dex-data-key": apiKey, "Accept": "application/json" },
      signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    throw httpError("Could not reach DexData. Please try again later.", 502);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (typeof payload.error === "string" ? payload.error : payload.error && payload.error.message) || payload.message || (
      response.status === 401 ? "DexData rejected the API key. Check the key in Render." :
      response.status === 403 ? "DexData denied access. Check your DexData plan and endpoint permissions." :
      response.status === 429 ? "DexData rate limit or credit allowance reached. Try again later." :
      "DexData returned HTTP " + response.status
    );
    throw httpError(message, response.status === 400 ? 400 : response.status === 429 ? 429 : 502);
  }
  if (!payload || typeof payload !== "object" || !("count" in payload)) throw httpError("DexData returned an unexpected response format. Check its current API response schema.", 502);
  const result = {
    provider: "DexData", network: SUPPORTED_CHAINS[chain], chain, mint,
    count: payload.count ?? null, origin: payload.origin ?? null, change: payload.change ?? null,
    updatedAt: new Date().toISOString(),
    note: "Indexed holder count and trends; not ranked wallet addresses or proof of unique beneficial owners."
  };
  cache.set(cacheKey, { at: Date.now(), value: result });
  return result;
}
module.exports = { getHolders, status };
