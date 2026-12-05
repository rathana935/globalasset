"use strict";

const cache = new Map();
const TTL = 5 * 60 * 1000;
const STALE_TTL = 30 * 60 * 1000;
const COIN_TTL = 60 * 1000;
const FX_TTL = 12 * 60 * 60 * 1000;
const FMP_TTL = 6 * 60 * 60 * 1000;
const TWELVE_DATA_MIN_INTERVAL = 1200;
let twelveDataQueue = Promise.resolve();
let twelveDataNextRequestAt = 0;
let twelveDataCooldownUntil = 0;
let fxCache = null;

const symbols = [
  { id:"bitcoin", name:"Bitcoin", ticker:"BTC", kind:"Crypto", icon:"₿", provider:"coingecko", coinId:"bitcoin" },
  { id:"ethereum", name:"Ethereum", ticker:"ETH", kind:"Crypto", icon:"Ξ", provider:"coingecko", coinId:"ethereum" },
  { id:"solana", name:"Solana", ticker:"SOL", kind:"Crypto", icon:"◎", provider:"coingecko", coinId:"solana" },
  { id:"apple", name:"Apple", ticker:"AAPL", kind:"Stocks", icon:"A", provider:"twelvedata", symbol:"AAPL", yahooSymbol:"AAPL", fmpSymbol:"AAPL" },
  { id:"nvidia", name:"NVIDIA", ticker:"NVDA", kind:"Stocks", icon:"N", provider:"twelvedata", symbol:"NVDA", yahooSymbol:"NVDA", fmpSymbol:"NVDA" },
  { id:"microsoft", name:"Microsoft", ticker:"MSFT", kind:"Stocks", icon:"M", provider:"twelvedata", symbol:"MSFT", yahooSymbol:"MSFT", fmpSymbol:"MSFT" },
  { id:"sp500", name:"S&P 500", ticker:"SPY", kind:"Stocks", icon:"S", provider:"twelvedata", symbol:"SPY", yahooSymbol:"SPY", fmpSymbol:"SPY", instrumentType:"ETF proxy" },
  { id:"gold", name:"Gold", ticker:"XAU/USD", kind:"Commodities", icon:"Au", provider:"twelvedata", symbol:"XAU/USD", yahooSymbol:"XAUUSD=X", instrumentType:"Spot proxy" },
  { id:"oil", name:"Crude Oil", ticker:"WTI", kind:"Commodities", icon:"O", provider:"twelvedata", symbol:"WTI", yahooSymbol:"CL=F", instrumentType:"Futures proxy" },
  { id:"eurusd", name:"Euro / US Dollar", ticker:"EUR/USD", kind:"Forex", icon:"€", provider:"twelvedata", symbol:"EUR/USD", yahooSymbol:"EURUSD=X" },
  { id:"gbpusd", name:"British Pound / US Dollar", ticker:"GBP/USD", kind:"Forex", icon:"£", provider:"twelvedata", symbol:"GBP/USD", yahooSymbol:"GBPUSD=X" },
  { id:"usdjpy", name:"US Dollar / Japanese Yen", ticker:"USD/JPY", kind:"Forex", icon:"¥", provider:"twelvedata", symbol:"USD/JPY", yahooSymbol:"JPY=X" }
];

function cached(key, ttl = TTL) {
  const item = cache.get(key);
  return item && Date.now() - item.at < ttl ? item.value : null;
}
function staleCached(key) {
  const item = cache.get(key);
  return item && Date.now() - item.at < STALE_TTL ? item.value : null;
}
function save(key, value) {
  cache.set(key, { at: Date.now(), value });
  return value;
}
function errorMessage(data, status) {
  return (data && (data.message || data.error)) || ("Provider returned HTTP " + status);
}
async function jsonFetch(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorMessage(data, response.status));
  if (data.status === "error" || data.code === -1) throw new Error(data.message || "Provider request failed");
  return data;
}
function isRateLimit(error) {
  return /429|rate.?limit|too many requests|api credits|credits.*exceeded|quota/i.test(String(error && error.message));
}
async function twelveDataFetch(url) {
  const request = async () => {
    if (Date.now() < twelveDataCooldownUntil) {
      throw new Error("Twelve Data rate-limit cooldown is active; using the backup market feed.");
    }
    const wait = twelveDataNextRequestAt - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    twelveDataNextRequestAt = Date.now() + TWELVE_DATA_MIN_INTERVAL;
    try {
      return await jsonFetch(url);
    } catch (error) {
      if (isRateLimit(error)) twelveDataCooldownUntil = Date.now() + 15 * 60 * 1000;
      else if (/401|403|unauthorized|invalid api.?key/i.test(error.message)) twelveDataCooldownUntil = Date.now() + 30 * 60 * 1000;
      throw error;
    }
  };
  const pending = twelveDataQueue.then(request, request);
  twelveDataQueue = pending.then(() => undefined, () => undefined);
  return pending;
}

async function getCoinMarkets() {
  const key = "coins";
  const old = cached(key, COIN_TTL);
  if (old) return old;
  const apiKey = process.env.COINGECKO_API_KEY;
  const headers = apiKey ? { "x-cg-demo-api-key": apiKey } : {};
  const data = await jsonFetch(
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,solana&price_change_percentage=24h",
    headers
  );
  if (!Array.isArray(data)) throw new Error("CoinGecko returned an unexpected response.");
  const mapped = data.map(x => ({
    id: x.id, name: x.name, ticker: String(x.symbol || "").toUpperCase(),
    kind: "Crypto", icon: String(x.symbol || "").toUpperCase(),
    price: Number(x.current_price), change24h: Number.isFinite(Number(x.price_change_percentage_24h)) ? Number(x.price_change_percentage_24h) : null,
    marketCap: x.market_cap, source: "CoinGecko",
    updatedAt: x.last_updated || new Date().toISOString()
  }));
  return save(key, mapped);
}

async function getYahooQuote(asset) {
  const key = "yahoo:" + asset.yahooSymbol;
  const old = cached(key);
  if (old) return old;
  const url = "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(asset.yahooSymbol) + "?range=5d&interval=1d";
  const data = await jsonFetch(url, { "User-Agent": "Mozilla/5.0 GlobalAsset/1.0", "Accept": "application/json" });
  const result = data && data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error((data && data.chart && data.chart.error && data.chart.error.description) || "Yahoo Finance quote unavailable.");
  const meta = result.meta || {};
  const quotes = result.indicators && result.indicators.quote && result.indicators.quote[0];
  const closes = quotes && Array.isArray(quotes.close) ? quotes.close.filter(Number.isFinite) : [];
  const price = Number(meta.regularMarketPrice ?? closes[closes.length - 1]);
  const previous = Number(meta.chartPreviousClose ?? meta.previousClose ?? closes[closes.length - 2]);
  if (!Number.isFinite(price)) throw new Error("Yahoo Finance did not return a valid quote for " + asset.yahooSymbol + ".");
  const change = Number.isFinite(previous) && previous !== 0 ? ((price - previous) / previous) * 100 : null;
  return save(key, {
    price,
    change24h: change,
    currency: meta.currency || (asset.kind === "Forex" ? "USD" : "USD"),
    source: "Yahoo Finance (backup)",
    updatedAt: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString(),
    warning: "Backup quote; prices may be delayed and Yahoo Finance does not provide a service-level guarantee."
  });
}

async function getTwelveQuote(asset) {
  const key = "td:" + asset.symbol;
  const old = cached(key);
  if (old) return old;
  if (!process.env.TWELVE_DATA_API_KEY) throw new Error("Twelve Data API key is not configured.");
  const url = "https://api.twelvedata.com/quote?symbol=" +
    encodeURIComponent(asset.symbol) + "&apikey=" + encodeURIComponent(process.env.TWELVE_DATA_API_KEY);
  const d = await twelveDataFetch(url);
  const price = Number(d.close || d.price);
  const change = Number(d.percent_change);
  if (!Number.isFinite(price)) throw new Error(d.message || ("No quote available for " + asset.symbol));
  return save(key, {
    price,
    change24h: Number.isFinite(change) ? change : null,
    source: "Twelve Data",
    updatedAt: d.datetime || new Date().toISOString(),
    currency: d.currency || "USD"
  });
}

async function getFmpQuote(asset) {
  if (!process.env.FMP_API_KEY || !asset.fmpSymbol) {
    throw new Error("FMP EOD feed is not configured for this asset.");
  }
  const key = "fmp:eod:" + asset.fmpSymbol;
  const old = cached(key, FMP_TTL);
  if (old) return old;
  const to = new Date();
  const from = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const date = d => d.toISOString().slice(0, 10);
  const url = "https://financialmodelingprep.com/stable/historical-price-eod/light?symbol=" +
    encodeURIComponent(asset.fmpSymbol) + "&from=" + date(from) + "&to=" + date(to) +
    "&apikey=" + encodeURIComponent(process.env.FMP_API_KEY);
  const data = await jsonFetch(url);
  if (!Array.isArray(data) || !data.length) {
    const detail = data && (data["Error Message"] || data.message || data.error);
    throw new Error(detail || "FMP returned no end-of-day prices for " + asset.fmpSymbol + ".");
  }
  const rows = data.filter(row => row && row.date && Number.isFinite(Number(row.price)))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!rows.length) throw new Error("FMP returned no valid end-of-day prices.");
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : null;
  const price = Number(latest.price);
  const change24h = previous && Number(previous.price) !== 0
    ? ((price - Number(previous.price)) / Number(previous.price)) * 100
    : null;
  return save(key, {
    price,
    change24h,
    currency: "USD",
    source: "Financial Modeling Prep (EOD)",
    updatedAt: new Date(latest.date + "T21:00:00Z").toISOString(),
    warning: "End-of-day closing price; not a live or intraday quote."
  });
}

async function getAssetQuote(asset) {
  if (asset.provider === "coingecko") return null;
  let primaryError = null;
  try {
    return await getTwelveQuote(asset);
  } catch (error) {
    primaryError = error;
  }
  let fmpError = null;
  try {
    const eod = await getFmpQuote(asset);
    return primaryError ? { ...eod, warning: "Twelve Data unavailable. " + eod.warning } : eod;
  } catch (error) {
    fmpError = error;
  }
  try {
    const backup = await getYahooQuote(asset);
    return {
      ...backup,
      warning: (primaryError ? "Twelve Data unavailable. " : "") +
        (fmpError && process.env.FMP_API_KEY && asset.fmpSymbol ? "FMP EOD unavailable. " : "") +
        (backup.warning || "")
    };
  } catch (backupError) {
    const previous = staleCached("td:" + asset.symbol) ||
      staleCached("fmp:eod:" + asset.fmpSymbol) ||
      staleCached("yahoo:" + asset.yahooSymbol);
    if (previous) {
      return { ...previous, isStale: true, warning: "Showing a previously cached quote because the current provider requests failed." };
    }
    throw new Error("Twelve Data: " + primaryError.message +
      (fmpError ? " · FMP: " + fmpError.message : "") +
      " · Yahoo backup: " + backupError.message);
  }
}

async function getAssetList() {
  const coinPromise = getCoinMarkets().catch(error => ({ error: error.message }));
  const results = await Promise.all(symbols.filter(s => s.provider === "twelvedata").map(async asset => {
    try {
      return { ...asset, ...await getAssetQuote(asset) };
    } catch (error) {
      return { ...asset, price: null, change24h: null, error: error.message, source: "Unavailable" };
    }
  }));
  const coins = await coinPromise;
  const crypto = Array.isArray(coins) ? coins : symbols.filter(s => s.kind === "Crypto").map(s => ({
    ...s, price: null, change24h: null, error: coins.error, source: "CoinGecko"
  }));
  return [...crypto, ...results].map(({ provider, coinId, symbol, yahooSymbol, fmpSymbol, ...rest }) => rest);
}

function yahooRange(interval, outputsize) {
  if (interval === "1min" || interval === "5min" || interval === "15min" || interval === "30min" || interval === "1h") {
    return { range: interval === "1min" ? "1d" : interval === "5min" ? "5d" : interval === "15min" ? "1mo" : interval === "30min" ? "1mo" : "3mo", interval: interval === "1h" ? "60m" : interval };
  }
  if (interval === "1week") return { range: "5y", interval: "1wk" };
  if (interval === "1month") return { range: "max", interval: "1mo" };
  return { range: outputsize > 30 ? "1y" : "3mo", interval: "1d" };
}
async function getYahooHistory(asset, interval, outputsize) {
  const period = yahooRange(interval, outputsize);
  const url = "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(asset.yahooSymbol) + "?range=" + period.range + "&interval=" + period.interval;
  const data = await jsonFetch(url, { "User-Agent": "Mozilla/5.0 GlobalAsset/1.0", "Accept": "application/json" });
  const result = data && data.chart && data.chart.result && data.chart.result[0];
  if (!result || !result.timestamp) throw new Error("Backup historical data is unavailable for " + asset.ticker + ".");
  const quote = result.indicators && result.indicators.quote && result.indicators.quote[0];
  if (!quote || !Array.isArray(quote.close)) throw new Error("Backup provider returned no historical prices.");
  const values = result.timestamp.map((stamp, index) => ({
    time: new Date(stamp * 1000).toISOString(),
    close: Number(quote.close[index]),
    open: Number(quote.open && quote.open[index]),
    high: Number(quote.high && quote.high[index]),
    low: Number(quote.low && quote.low[index])
  })).filter(item => Number.isFinite(item.close));
  return values.slice(-outputsize);
}
async function getHistory(symbol, interval = "1day", outputsize = 30) {
  const asset = historySymbols.find(item => item.symbol.toLowerCase() === String(symbol).toLowerCase() || item.id.toLowerCase() === String(symbol).toLowerCase());
  if (!asset) throw new Error("Unsupported historical symbol.");
  const key = "history:" + asset.id + ":" + interval + ":" + outputsize;
  const old = cached(key);
  if (old) return old;
  let primaryError = null;
  if (process.env.TWELVE_DATA_API_KEY && Date.now() >= twelveDataCooldownUntil) {
    try {
      const url = "https://api.twelvedata.com/time_series?symbol=" + encodeURIComponent(asset.symbol) +
        "&interval=" + encodeURIComponent(interval) + "&outputsize=" + outputsize +
        "&apikey=" + encodeURIComponent(process.env.TWELVE_DATA_API_KEY);
      const d = await twelveDataFetch(url);
      if (!Array.isArray(d.values)) throw new Error(d.message || "Twelve Data returned no historical values.");
      const values = d.values.slice().reverse().map(v => ({
        time: v.datetime, close: Number(v.close), open: Number(v.open), high: Number(v.high), low: Number(v.low)
      })).filter(v => Number.isFinite(v.close));
      return save(key, values);
    } catch (error) { primaryError = error; }
  } else {
    primaryError = new Error("Twelve Data is not configured or is cooling down.");
  }
  let fmpHistoryError = null;
  if (interval === "1day" && asset.fmpSymbol && process.env.FMP_API_KEY) {
    try {
      const daysBack = Math.max(14, outputsize * 2);
      const from = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const to = new Date().toISOString().slice(0, 10);
      const url = "https://financialmodelingprep.com/stable/historical-price-eod/light?symbol=" +
        encodeURIComponent(asset.fmpSymbol) + "&from=" + from + "&to=" + to +
        "&apikey=" + encodeURIComponent(process.env.FMP_API_KEY);
      const data = await jsonFetch(url);
      if (!Array.isArray(data)) throw new Error((data && (data["Error Message"] || data.message)) || "FMP history response was unexpected.");
      const values = data.filter(row => row && row.date && Number.isFinite(Number(row.price)))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(-outputsize)
        .map(row => ({ time: row.date, close: Number(row.price), open: null, high: null, low: null }));
      if (!values.length) throw new Error("FMP returned no daily historical prices.");
      return save(key, values);
    } catch (error) { fmpHistoryError = error; }
  }
  try {
    const values = await getYahooHistory(asset, interval, outputsize);
    if (!values.length) throw new Error("No historical values were returned.");
    return save(key, values);
  } catch (backupError) {
    const previous = staleCached(key);
    if (previous) return previous;
    throw new Error("Historical data unavailable. " + (primaryError ? primaryError.message + " · " : "") +
      (fmpHistoryError ? "FMP: " + fmpHistoryError.message + " · " : "") + backupError.message);
  }
}

async function getFxRates() {
  if (fxCache && Date.now() - fxCache.at < FX_TTL) return fxCache.value;
  const data = await jsonFetch("https://open.er-api.com/v6/latest/USD");
  if (data.result !== "success" || !data.rates || !Number.isFinite(Number(data.rates.USD))) {
    throw new Error("Exchange-rate provider returned an unexpected response.");
  }
  fxCache = { at: Date.now(), value: data };
  return data;
}
async function convert(amount, from, to) {
  if (from === to) return { amount, result: amount, rate: 1, from, to, source: "Identity" };
  const data = await getFxRates();
  const fromRate = Number(data.rates[from]);
  const toRate = Number(data.rates[to]);
  if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0) {
    throw new Error("The free exchange-rate feed does not currently support " + from + " or " + to + ".");
  }
  const rate = toRate / fromRate;
  return {
    amount, result: amount * rate, rate, from, to,
    source: "ExchangeRate-API (daily reference rates)",
    updatedAt: data.time_last_update_utc || new Date().toISOString(),
    warning: "Reference rates are updated periodically and may differ from a live trading rate."
  };
}

async function getNews() {
  if (!process.env.FINNHUB_API_KEY) throw new Error("Finnhub API key is not configured.");
  let data;
  try {
    data = await jsonFetch("https://finnhub.io/api/v1/news?category=general&token=" + encodeURIComponent(process.env.FINNHUB_API_KEY));
  } catch (error) {
    if (/HTTP 401|HTTP 403/i.test(error.message)) throw new Error("Finnhub rejected the news API key. Check FINNHUB_API_KEY in Render.");
    if (isRateLimit(error)) throw new Error("Finnhub news rate limit reached. Please try again later.");
    throw error;
  }
  if (!Array.isArray(data)) throw new Error("Finnhub returned an unexpected news response.");
  return data.slice(0, 20).map(n => ({
    headline: n.headline, summary: n.summary, source: n.source, url: n.url, image: n.image,
    datetime: n.datetime ? new Date(n.datetime * 1000).toISOString() : null
  }));
}

function providers() {
  return {
    coingecko: { available: true, apiKeyConfigured: Boolean(process.env.COINGECKO_API_KEY), access: process.env.COINGECKO_API_KEY ? "demo-key" : "public" },
    twelveData: {
      available: Boolean(process.env.TWELVE_DATA_API_KEY),
      apiKeyConfigured: Boolean(process.env.TWELVE_DATA_API_KEY),
      coolingDown: Date.now() < twelveDataCooldownUntil,
      cooldownUntil: twelveDataCooldownUntil ? new Date(twelveDataCooldownUntil).toISOString() : null
    },
    fmp: { available: Boolean(process.env.FMP_API_KEY), apiKeyConfigured: Boolean(process.env.FMP_API_KEY), access: "Basic plan supports end-of-day data; not real-time; 250 calls/day" },
    yahooFinance: { available: true, access: "unofficial public chart endpoint; may be delayed or restricted" },
    exchangeRates: { available: true, access: "free daily reference rates; not a live trading feed" },
    finnhub: { available: Boolean(process.env.FINNHUB_API_KEY), apiKeyConfigured: Boolean(process.env.FINNHUB_API_KEY) }
  };
}
const historySymbols = symbols.filter(item => item.provider === "twelvedata").map(item => ({
  id: item.id, symbol: item.symbol, name: item.name, yahooSymbol: item.yahooSymbol
}));
function clearCache() { cache.clear(); fxCache = null; }
module.exports = { symbols, historySymbols, getAssetList, getHistory, convert, getNews, providers, clearCache };
