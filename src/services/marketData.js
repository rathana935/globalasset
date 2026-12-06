"use strict";

const cache = new Map();
const TTL = 5 * 60 * 1000;
const STALE_TTL = 30 * 60 * 1000;
const COIN_TTL = 60 * 1000;
const FX_TTL = 12 * 60 * 60 * 1000;
const FMP_TTL = 6 * 60 * 60 * 1000;
let fxCache = null;
const newsCache = new Map();
const NEWS_TTL = 5 * 60 * 1000;
const NEWS_STALE_TTL = 30 * 60 * 1000;

const symbols = [
  { id:"bitcoin", name:"Bitcoin", ticker:"BTC", kind:"Crypto", icon:"₿", provider:"coingecko", coinId:"bitcoin" },
  { id:"ethereum", name:"Ethereum", ticker:"ETH", kind:"Crypto", icon:"Ξ", provider:"coingecko", coinId:"ethereum" },
  { id:"solana", name:"Solana", ticker:"SOL", kind:"Crypto", icon:"◎", provider:"coingecko", coinId:"solana" },
  { id:"apple", name:"Apple", ticker:"AAPL", kind:"Stocks", icon:"A", provider:"market", symbol:"AAPL", yahooSymbol:"AAPL", fmpSymbol:"AAPL" },
  { id:"nvidia", name:"NVIDIA", ticker:"NVDA", kind:"Stocks", icon:"N", provider:"market", symbol:"NVDA", yahooSymbol:"NVDA", fmpSymbol:"NVDA" },
  { id:"microsoft", name:"Microsoft", ticker:"MSFT", kind:"Stocks", icon:"M", provider:"market", symbol:"MSFT", yahooSymbol:"MSFT", fmpSymbol:"MSFT" },
  { id:"sp500", name:"S&P 500", ticker:"SPY", kind:"Stocks", icon:"S", provider:"market", symbol:"SPY", yahooSymbol:"SPY", fmpSymbol:"SPY", instrumentType:"ETF proxy" },
  { id:"gold", name:"Gold", ticker:"XAU/USD", kind:"Commodities", icon:"Au", provider:"market", symbol:"XAU/USD", yahooSymbol:"GC=F", instrumentType:"Gold futures proxy" },
  { id:"oil", name:"Crude Oil", ticker:"WTI", kind:"Commodities", icon:"O", provider:"market", symbol:"WTI", yahooSymbol:"CL=F", instrumentType:"Futures proxy" },
  { id:"eurusd", name:"Euro / US Dollar", ticker:"EUR/USD", kind:"Forex", icon:"€", provider:"market", symbol:"EUR/USD", yahooSymbol:"EURUSD=X" },
  { id:"gbpusd", name:"British Pound / US Dollar", ticker:"GBP/USD", kind:"Forex", icon:"£", provider:"market", symbol:"GBP/USD", yahooSymbol:"GBPUSD=X" },
  { id:"usdjpy", name:"US Dollar / Japanese Yen", ticker:"USD/JPY", kind:"Forex", icon:"¥", provider:"market", symbol:"USD/JPY", yahooSymbol:"JPY=X" }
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
function isValidPrice(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0;
}
function validTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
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
  const mapped = symbols.filter(asset => asset.kind === "Crypto").map(asset => {
    const row = data.find(item => item && item.id === asset.coinId);
    if (!row || !isValidPrice(row.current_price)) {
      return { id: asset.id, name: asset.name, ticker: asset.ticker, kind: asset.kind, icon: asset.icon, price: null, change24h: null, marketCap: null, source: "CoinGecko", updatedAt: null, quoteStatus: "UNAVAILABLE", error: "CoinGecko did not return a valid positive price for this asset." };
    }
    const change = row.price_change_percentage_24h == null || row.price_change_percentage_24h === "" ? null : Number(row.price_change_percentage_24h);
    const cap = row.market_cap == null || row.market_cap === "" ? null : Number(row.market_cap);
    return { id: asset.id, name: asset.name, ticker: asset.ticker, kind: asset.kind, icon: asset.icon,
      price: Number(row.current_price), change24h: Number.isFinite(change) ? change : null, changePeriod: "24-hour",
      marketCap: Number.isFinite(cap) && cap >= 0 ? cap : null, source: "CoinGecko",
      updatedAt: validTimestamp(row.last_updated), quoteStatus: "DELAYED", warning: "Provider-reported market data; refresh timing depends on CoinGecko access and is not guaranteed real-time." };
  });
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
  const rawPrice = meta.regularMarketPrice ?? closes[closes.length - 1];
  const price = Number(rawPrice);
  const previous = Number(meta.chartPreviousClose ?? meta.previousClose ?? closes[closes.length - 2]);
  if (!isValidPrice(rawPrice)) throw new Error("Yahoo Finance did not return a valid positive quote for " + asset.yahooSymbol + ".");
  const change = isValidPrice(previous) ? ((price - previous) / previous) * 100 : null;
  const quoteTime = Number.isFinite(Number(meta.regularMarketTime)) && Number(meta.regularMarketTime) > 0
    ? new Date(Number(meta.regularMarketTime) * 1000).toISOString() : null;
  const quoteAge = quoteTime ? Date.now() - Date.parse(quoteTime) : null;
  let quoteStatus = "DELAYED";
  if (quoteAge !== null && quoteAge > 24 * 60 * 60 * 1000) {
    quoteStatus = asset.kind === "Forex" ? "LAST_AVAILABLE" : "LAST_CLOSE";
  }
  return save(key, {
    price,
    change24h: change,
    changePeriod: "since previous close",
    currency: meta.currency || "USD",
    source: "Yahoo Finance (free public feed)",
    quoteStatus,
    updatedAt: quoteTime,
    warning: quoteStatus === "LAST_CLOSE"
      ? "This is the last available session close. The relevant market may be closed; it is not a live quote."
      : quoteStatus === "LAST_AVAILABLE"
        ? "This is the last available forex quote. Forex markets may be closed; the free feed does not guarantee real-time updates."
        : "Unofficial free quote feed; prices may be delayed, restricted or unavailable. Real-time delivery is not guaranteed."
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
  const rows = data.filter(row => row && validTimestamp(row.date) && isValidPrice(row.price))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!rows.length) throw new Error("FMP returned no valid end-of-day prices.");
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : null;
  const price = Number(latest.price);
  const change24h = previous && isValidPrice(previous.price)
    ? ((price - Number(previous.price)) / Number(previous.price)) * 100
    : null;
  return save(key, {
    price,
    change24h,
    changePeriod: "daily",
    currency: "USD",
    source: "Financial Modeling Prep (EOD fallback)",
    quoteStatus: "EOD",
    updatedAt: null,
    quoteDate: latest.date,
    warning: "End-of-day closing price for " + latest.date + "; not a live or intraday quote."
  });
}

async function getAssetQuote(asset) {
  let yahooError = null;
  // Prefer the free public quote endpoint; it is still not guaranteed real-time.
  try {
    return await getYahooQuote(asset);
  } catch (error) {
    yahooError = error;
  }
  let fmpError = null;
  // FMP is only an optional end-of-day fallback when a key is configured.
  if (asset.fmpSymbol && process.env.FMP_API_KEY) {
    try {
      const eod = await getFmpQuote(asset);
      return { ...eod, warning: "Yahoo free quote unavailable. " + (eod.warning || "") };
    } catch (error) {
      fmpError = error;
    }
  }
  try {
    throw yahooError || new Error("Free quote unavailable.");
  } catch (backupError) {
    const candidates = [staleCached("fmp:eod:" + asset.fmpSymbol), staleCached("yahoo:" + asset.yahooSymbol)].filter(Boolean);
    const timestampOf = quote => Date.parse(quote.updatedAt || quote.quoteDate || "") || 0;
    const previous = candidates.sort((a, b) => timestampOf(b) - timestampOf(a))[0];
    if (previous) {
      return { ...previous, quoteStatus: "STALE", isStale: true, warning: "Showing a previously cached quote because current provider requests failed. Check the timestamp before relying on it." };
    }
    throw new Error((yahooError ? "Free quote: " + yahooError.message + " · " : "") +
      (fmpError ? "FMP EOD fallback: " + fmpError.message : backupError.message));
  }
}

async function getAssetList() {
  const coinPromise = getCoinMarkets().catch(error => ({ error: error.message }));
  const results = await Promise.all(symbols.filter(s => s.provider === "market").map(async asset => {
    try {
      return { ...asset, ...await getAssetQuote(asset) };
    } catch (error) {
      return { ...asset, price: null, change24h: null, quoteStatus: "UNAVAILABLE", error: error.message, source: "Unavailable" };
    }
  }));
  const coins = await coinPromise;
  const crypto = Array.isArray(coins) ? coins : symbols.filter(s => s.kind === "Crypto").map(s => ({
    ...s, price: null, change24h: null, quoteStatus: "UNAVAILABLE", error: coins.error, source: "CoinGecko"
  }));
  return [...crypto, ...results].map(({ provider, coinId, symbol, yahooSymbol, fmpSymbol, ...rest }) => rest);
}

function yahooRange(interval, outputsize) {
  if (interval === "1min") return { range: "1d", interval: "1m" };
  if (interval === "5min") return { range: "5d", interval: "5m" };
  if (interval === "15min") return { range: "1mo", interval: "15m" };
  if (interval === "30min") return { range: "1mo", interval: "30m" };
  if (interval === "1h") return { range: "1d", interval: "60m" };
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
  })).filter(item => isValidPrice(item.close));
  return values.slice(-outputsize);
}
async function getHistory(symbol, interval = "1day", outputsize = 30) {
  const asset = historySymbols.find(item => item.symbol.toLowerCase() === String(symbol).toLowerCase() || item.id.toLowerCase() === String(symbol).toLowerCase());
  if (!asset) throw new Error("Unsupported historical symbol.");
  const key = "history:" + asset.id + ":" + interval + ":" + outputsize;
  const old = cached(key);
  if (old) return old;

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
      const values = data.filter(row => row && validTimestamp(row.date) && isValidPrice(row.price))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(-outputsize)
        .map(row => ({ time: row.date, close: Number(row.price), open: null, high: null, low: null }));
      if (!values.length) throw new Error("FMP returned no daily historical prices.");
      return save(key, {
        values,
        source: "Financial Modeling Prep (EOD)",
        warning: "Daily closing prices; not intraday or real-time data.",
        updatedAt: values[values.length - 1].time,
        interval,
        isStale: false
      });
    } catch (error) { fmpHistoryError = error; }
  }

  try {
    const values = await getYahooHistory(asset, interval, outputsize);
    if (!values.length) throw new Error("No historical values were returned.");
    return save(key, {
      values,
      source: "Yahoo Finance (backup)",
      warning: "Historical prices may be delayed. Yahoo Finance is an unofficial data endpoint.",
      updatedAt: values[values.length - 1].time,
      interval,
      isStale: false
    });
  } catch (backupError) {
    const previous = staleCached(key);
    if (previous) {
      return { ...previous, isStale: true, warning: "Showing previously cached historical data because current provider requests failed." };
    }
    throw new Error("Historical data unavailable. " +
      (fmpHistoryError ? "FMP: " + fmpHistoryError.message + " · " : "") + backupError.message);
  }
}
async function getFxRates() {
  if (fxCache && Date.now() - fxCache.at < FX_TTL) return fxCache.value;
  try {
    const data = await jsonFetch("https://open.er-api.com/v6/latest/USD");
    if (data.result !== "success" || !data.rates || !Number.isFinite(Number(data.rates.USD))) {
      throw new Error("Exchange-rate provider returned an unexpected response.");
    }
    fxCache = { at: Date.now(), value: data };
    return data;
  } catch (error) {
    if (fxCache && Date.now() - fxCache.at < 7 * 24 * 60 * 60 * 1000) return { ...fxCache.value, _stale: true };
    throw error;
  }
}
async function convert(amount, from, to) {
  if (from === to) return { amount, result: amount, rate: 1, from, to, source: "Identity" };
  const data = await getFxRates();
  const fromRate = Number(data.rates[from]);
  const toRate = Number(data.rates[to]);
  if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0 || toRate <= 0) {
    throw new Error("The free exchange-rate feed does not currently support " + from + " or " + to + ".");
  }
  if (toRate <= 0) throw new Error("The exchange-rate provider returned an invalid rate for " + to + ".");
  const rate = toRate / fromRate;
  const result = amount * rate;
  if (!Number.isFinite(result)) throw new Error("The converted amount is outside the supported numeric range.");
  return {
    amount, result, rate, from, to,
    source: "ExchangeRate-API (daily reference rates)",
    updatedAt: data.time_last_update_utc || new Date().toISOString(),
    warning: data._stale ? "Provider unavailable; using a previously cached reference rate. It may be up to 7 days old." : "Reference rates are updated periodically and may differ from a live trading rate."
  };
}

async function getNews(requestedCategory = "general") {
  const allowedCategories = new Set(["general", "crypto", "forex", "merger"]);
  const category = allowedCategories.has(String(requestedCategory).toLowerCase()) ? String(requestedCategory).toLowerCase() : "general";
  const cachedNews = newsCache.get(category);
  if (cachedNews && Date.now() - cachedNews.at < NEWS_TTL) return cachedNews.articles;
  if (!process.env.FINNHUB_API_KEY) {
    if (cachedNews && Date.now() - cachedNews.at < NEWS_STALE_TTL) return cachedNews.articles;
    throw new Error("Finnhub API key is not configured.");
  }
  try {
    const data = await jsonFetch("https://finnhub.io/api/v1/news?category=" + encodeURIComponent(category) + "&token=" + encodeURIComponent(process.env.FINNHUB_API_KEY));
    if (!Array.isArray(data)) throw new Error("Finnhub returned an unexpected news response.");
    const articles = data.slice(0, 20).map(n => {
      let url = null;
      try { const parsed = new URL(String(n.url || "")); if (["https:", "http:"].includes(parsed.protocol)) url = parsed.href; } catch (_) {}
      const timestamp = Number(n.datetime);
      let image = null;
      try { const parsedImage = new URL(String(n.image || "")); if (["https:", "http:"].includes(parsedImage.protocol)) image = parsedImage.href; } catch (_) {}
      return {
        headline: String(n.headline || "").trim(),
        summary: String(n.summary || "").trim(),
        source: String(n.source || "Market news publisher").trim(),
        url, image,
        datetime: Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000).toISOString() : null
      };
    }).filter(article => article.headline && article.url);
    newsCache.set(category, { at: Date.now(), articles });
    return articles;
  } catch (error) {
    if (cachedNews && Date.now() - cachedNews.at < NEWS_STALE_TTL) return cachedNews.articles;
    if (/HTTP 401|HTTP 403/i.test(error.message)) throw new Error("Finnhub rejected the news API key. Check FINNHUB_API_KEY in Render.");
    if (isRateLimit(error)) throw new Error("Finnhub news rate limit reached. Please try again later.");
    throw error;
  }
}

function providers() {
  return {
    coingecko: { available: true, apiKeyConfigured: Boolean(process.env.COINGECKO_API_KEY), access: process.env.COINGECKO_API_KEY ? "demo-key" : "public", quotePolicy: "Provider-reported prices; update frequency is plan-dependent and not guaranteed real-time." },
    fmp: { available: Boolean(process.env.FMP_API_KEY), apiKeyConfigured: Boolean(process.env.FMP_API_KEY), access: "Optional end-of-day fallback only; not real-time." },
    yahooFinance: { available: true, access: "unofficial public chart endpoint; may be delayed or restricted" },
    exchangeRates: { available: true, access: "free daily reference rates; not a live trading feed" },
    finnhub: { available: Boolean(process.env.FINNHUB_API_KEY), apiKeyConfigured: Boolean(process.env.FINNHUB_API_KEY) }
  };
}
const historySymbols = symbols.filter(item => item.provider === "market").map(item => ({
  id: item.id, symbol: item.symbol, name: item.name,
  yahooSymbol: item.yahooSymbol, fmpSymbol: item.fmpSymbol || null
}));
function clearCache() { cache.clear(); fxCache = null; newsCache.clear(); }
module.exports = { symbols, historySymbols, getAssetList, getHistory, convert, getNews, providers, clearCache };
