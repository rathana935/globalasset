
const cache = new Map();
const TTL = 60 * 1000;
const STALE_TTL = 15 * 60 * 1000;
const TWELVE_DATA_MIN_INTERVAL = 1200;
let twelveDataQueue = Promise.resolve();
let twelveDataNextRequestAt = 0;
let twelveDataCooldownUntil = 0;

const symbols = [
  { id:"bitcoin", name:"Bitcoin", ticker:"BTC", kind:"Crypto", icon:"₿", provider:"coingecko", coinId:"bitcoin" },
  { id:"ethereum", name:"Ethereum", ticker:"ETH", kind:"Crypto", icon:"Ξ", provider:"coingecko", coinId:"ethereum" },
  { id:"solana", name:"Solana", ticker:"SOL", kind:"Crypto", icon:"◎", provider:"coingecko", coinId:"solana" },
  { id:"apple", name:"Apple", ticker:"AAPL", kind:"Stocks", icon:"A", provider:"twelvedata", symbol:"AAPL" },
  { id:"nvidia", name:"NVIDIA", ticker:"NVDA", kind:"Stocks", icon:"N", provider:"twelvedata", symbol:"NVDA" },
  { id:"microsoft", name:"Microsoft", ticker:"MSFT", kind:"Stocks", icon:"M", provider:"twelvedata", symbol:"MSFT" },
  { id:"sp500", name:"S&P 500", ticker:"SPY", kind:"Stocks", icon:"S", provider:"twelvedata", symbol:"SPY", instrumentType:"ETF proxy" },
  { id:"gold", name:"Gold", ticker:"XAU/USD", kind:"Commodities", icon:"Au", provider:"twelvedata", symbol:"XAU/USD" },
  { id:"oil", name:"Crude Oil", ticker:"WTI", kind:"Commodities", icon:"O", provider:"twelvedata", symbol:"WTI" },
  { id:"eurusd", name:"Euro / US Dollar", ticker:"EUR/USD", kind:"Forex", icon:"€", provider:"twelvedata", symbol:"EUR/USD" },
  { id:"gbpusd", name:"British Pound / US Dollar", ticker:"GBP/USD", kind:"Forex", icon:"£", provider:"twelvedata", symbol:"GBP/USD" },
  { id:"usdjpy", name:"US Dollar / Japanese Yen", ticker:"USD/JPY", kind:"Forex", icon:"¥", provider:"twelvedata", symbol:"USD/JPY" }
];

function cached(key) {
  const item = cache.get(key);
  if (item && Date.now() - item.at < TTL) return item.value;
  return null;
}

function staleCached(key) {
  const item = cache.get(key);
  return item && Date.now() - item.at < STALE_TTL ? item.value : null;
}

function save(key, value) {
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function jsonFetch(url, headers = {}) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(12000)
  });

  if (!response.ok) {
    throw new Error(`Provider returned HTTP ${response.status}`);
  }

  const data = await response.json();

  if (data.status === "error" || data.code) {
    throw new Error(data.message || "Provider request failed");
  }

  return data;
}

async function twelveDataFetch(url) {
  const request = async () => {
    if (Date.now() < twelveDataCooldownUntil) {
      throw new Error("Provider rate limit cooldown active (HTTP 429)");
    }
    const wait = twelveDataNextRequestAt - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    twelveDataNextRequestAt = Date.now() + TWELVE_DATA_MIN_INTERVAL;
    try {
      return await jsonFetch(url);
    } catch (error) {
      if (/429|rate.?limit|too many requests|api credits/i.test(error.message)) {
        twelveDataCooldownUntil = Date.now() + 30 * 1000;
      }
      throw error;
    }
  };
  const pending = twelveDataQueue.then(request, request);
  twelveDataQueue = pending.then(() => undefined, () => undefined);
  return pending;
}

async function getCoinMarkets() {
  const key = "coins";
  const old = cached(key);
  if (old) return old;

  const apiKey = process.env.COINGECKO_API_KEY;
  const headers = apiKey
    ? { "x-cg-demo-api-key": apiKey }
    : {};

  const data = await jsonFetch(
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,solana&price_change_percentage=24h",
    headers
  );

  const mapped = data.map(x => ({
    id: x.id,
    name: x.name,
    ticker: x.symbol.toUpperCase(),
    kind: "Crypto",
    icon: x.symbol.toUpperCase(),
    price: x.current_price,
    change24h: x.price_change_percentage_24h,
    marketCap: x.market_cap,
    source: "CoinGecko",
    updatedAt: new Date().toISOString()
  }));

  return save(key, mapped);
}

async function getTwelveQuote(symbol) {
  const key = `td:${symbol}`;
  const old = cached(key);
  if (old) return old;

  if (!process.env.TWELVE_DATA_API_KEY) {
    throw new Error("Twelve Data API key is not configured");
  }

  const url =
    `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(process.env.TWELVE_DATA_API_KEY)}`;

  try {
    const d = await twelveDataFetch(url);
    const price = Number(d.close || d.price);
    const change = Number(d.percent_change);
    if (!Number.isFinite(price)) throw new Error(d.message || `No quote available for ${symbol}`);
    return save(key, {
      price,
      change24h: Number.isFinite(change) ? change : null,
      source: "Twelve Data",
      updatedAt: new Date().toISOString(),
      currency: d.currency || "USD"
    });
  } catch (error) {
    const previous = staleCached(key);
    if (previous && /429|rate.?limit|too many requests|api credits/i.test(error.message)) {
      return { ...previous, isStale: true, warning: "Showing the last successful quote because the provider rate limit was reached." };
    }
    throw error;
  }
}
async function getAssetList() {
  const coinPromise = getCoinMarkets().catch(e => ({
    error: e.message
  }));

  const results = await Promise.all(
    symbols
      .filter(s => s.provider === "twelvedata")
      .map(async s => {
        try {
          return {
            ...s,
            ...await getTwelveQuote(s.symbol)
          };
        } catch (e) {
          return {
            ...s,
            price: null,
            change24h: null,
            error: e.message,
            source: "Twelve Data"
          };
        }
      })
  );

  const coins = await coinPromise;

  const crypto = Array.isArray(coins)
    ? coins
    : symbols
        .filter(s => s.kind === "Crypto")
        .map(s => ({
          ...s,
          price: null,
          change24h: null,
          error: coins.error,
          source: "CoinGecko"
        }));

  return [...crypto, ...results].map(
    ({ provider, coinId, symbol, ...rest }) => rest
  );
}

async function getHistory(symbol, interval = "1day", outputsize = 30) {
  if (!process.env.TWELVE_DATA_API_KEY) {
    throw new Error("Twelve Data API key is not configured");
  }

  const key = `history:${symbol}:${interval}:${outputsize}`;
  const old = cached(key);
  if (old) return old;

  const url =
    `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&outputsize=${outputsize}&apikey=${encodeURIComponent(process.env.TWELVE_DATA_API_KEY)}`;

  const d = await jsonFetch(url);

  if (!Array.isArray(d.values)) {
    throw new Error(d.message || "Historical data unavailable");
  }

  return save(
    key,
    d.values.reverse().map(v => ({
      time: v.datetime,
      close: Number(v.close),
      open: Number(v.open),
      high: Number(v.high),
      low: Number(v.low)
    }))
  );
}

async function convert(amount, from, to) {
  if (from === to) {
    return {
      amount,
      result: amount,
      rate: 1,
      source: "Identity"
    };
  }

  if (!process.env.TWELVE_DATA_API_KEY) {
    throw new Error("Currency conversion requires a Twelve Data API key");
  }

  const d = await jsonFetch(
    `https://api.twelvedata.com/exchange_rate?symbol=${encodeURIComponent(from + "/" + to)}&apikey=${encodeURIComponent(process.env.TWELVE_DATA_API_KEY)}`
  );

  const rate = Number(d.rate);

  if (!Number.isFinite(rate)) {
    throw new Error(d.message || "Exchange rate unavailable");
  }

  return {
    amount,
    result: amount * rate,
    rate,
    from,
    to,
    source: "Twelve Data",
    updatedAt: d.datetime || new Date().toISOString()
  };
}

async function getNews() {
  if (!process.env.FINNHUB_API_KEY) {
    throw new Error("Finnhub API key is not configured");
  }

  let data;
  try {
    data = await jsonFetch(
      `https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(process.env.FINNHUB_API_KEY)}`
    );
  } catch (error) {
    if (/HTTP 401|HTTP 403/.test(error.message)) {
      throw new Error("Finnhub rejected the news API key. Check that FINNHUB_API_KEY is valid and active in Render environment variables, then redeploy.");
    }
    if (/HTTP 429/.test(error.message)) {
      throw new Error("Finnhub news rate limit reached. Please try again later.");
    }
    throw error;
  }

  if (!Array.isArray(data)) {
    throw new Error("Finnhub returned an unexpected news response.");
  }

  return data.slice(0, 20).map(n => ({
    headline: n.headline,
    summary: n.summary,
    source: n.source,
    url: n.url,
    image: n.image,
    datetime: n.datetime
      ? new Date(n.datetime * 1000).toISOString()
      : null
  }));
}

function providers() {
  return {
    // CoinGecko's public API can be called without a key; a demo key is optional.
    coingecko: {
      available: true,
      apiKeyConfigured: Boolean(process.env.COINGECKO_API_KEY),
      access: process.env.COINGECKO_API_KEY ? "demo-key" : "public"
    },
    twelveData: {
      available: Boolean(process.env.TWELVE_DATA_API_KEY),
      apiKeyConfigured: Boolean(process.env.TWELVE_DATA_API_KEY)
    },
    finnhub: {
      available: Boolean(process.env.FINNHUB_API_KEY),
      apiKeyConfigured: Boolean(process.env.FINNHUB_API_KEY)
    }
  };
}

const historySymbols = symbols
  .filter(item => item.provider === "twelvedata" && item.symbol)
  .map(item => ({ id: item.id, symbol: item.symbol, name: item.name }));

function clearCache() {
  cache.clear();
}

module.exports = {
  symbols,
  historySymbols,
  getAssetList,
  getHistory,
  convert,
  getNews,
  providers,
  clearCache
};
