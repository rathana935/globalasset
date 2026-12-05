# GlobalAsset

GlobalAsset is a market-information dashboard for cryptocurrency, stocks, indices, commodities and foreign exchange. It includes a public dashboard, quote API, supported-symbol history charts, currency conversion, market headlines and a protected admin status page.

> **Important:** Market information is supplied by third-party providers. Availability, delays, symbol coverage and rate limits depend on each provider's current API plan. This project is informational and is not investment advice.

## Requirements

- Node.js 20 or newer
- npm
- Optional: PostgreSQL
- Optional provider API keys

## Run locally

1. Clone the repository and open its folder.
2. Install packages:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env` and set the values you need.
4. Start the server:

   ```bash
   npm start
   ```

5. Open `http://localhost:3000`. The admin page is at `http://localhost:3000/admin`.

For development with automatic restart, run `npm run dev`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | Server port; hosting platforms usually set this automatically |
| `ADMIN_KEY` | For admin access | Long, private random secret used by the admin API |
| `COINGECKO_API_KEY` | No | Optional CoinGecko demo key; public API access is attempted without it |
| `TWELVE_DATA_API_KEY` | Optional | Primary quotes and supported history charts; subject to plan limits |\n| `FMP_API_KEY` | No | Optional end-of-day fallback for AAPL, NVDA, MSFT and SPY; Basic tier has 250 calls/day and is not real-time |
| `FINNHUB_API_KEY` | For news | Market headlines |
| `DATABASE_URL` | No | PostgreSQL connection string |
| `DATABASE_SSL` | No | Set to `true` when your database provider requires TLS |

Never commit your real `.env` file or expose provider keys in frontend JavaScript.

## Live-data providers

- **CoinGecko:** cryptocurrency quotes for Bitcoin, Ethereum and Solana. A demo key is optional, but unauthenticated access can be rate-limited.
- **Twelve Data:** primary quotes for selected stocks, indices, commodities and forex pairs; historical series for supported symbols.\n- **Financial Modeling Prep (optional):** end-of-day backup prices for AAPL, NVDA, MSFT and SPY when `FMP_API_KEY` is configured. Its free Basic plan is limited to 250 requests per day and does not provide real-time quotes. FMP states that public display or redistribution may require a separate data display and licensing agreement; confirm permission before enabling it on a public website.\n- **Yahoo Finance:** unofficial backup quote and history source; it may be delayed, restricted or changed without notice.
- **Finnhub:** latest headlines.

A provider being configured does not guarantee every symbol or endpoint is included in its plan. An individual quote can be unavailable while other markets continue to load.

## API endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Server health |
| GET | `/api/market/assets` | Market catalogue and quotes |
| GET | `/api/market/quote/:id` | Quote for a catalogue asset |
| GET | `/api/market/history/:symbol?interval=1day&outputsize=30` | Historical series for an allowlisted Twelve Data symbol |
| GET | `/api/market/convert?amount=100&from=USD&to=KHR` | Currency conversion |
| GET | `/api/market/news` | Latest headlines |
| GET | `/api/market/providers` | Provider configuration status |
| GET | `/api/admin/stats` | Admin statistics; requires `x-admin-key` |
| POST | `/api/admin/cache/clear` | Clear quote cache; requires `x-admin-key` |

Historical-data requests are restricted to symbols in the server-side asset catalogue. Unsupported symbols return HTTP 400. Quote values may be delayed or end-of-day depending on the provider; the dashboard does not promise real-time pricing.

## Database

PostgreSQL is optional. When `DATABASE_URL` is set, the server connects and applies `database/schema.sql` during startup. The schema currently creates the optional `feedback` and `admin_audit` tables. The public market dashboard does not require member accounts or a database.

## Deploy to Render

1. Push this repository to GitHub and create a **Web Service** in Render.
2. Connect the repository and select the `main` branch.
3. Set **Build Command** to `npm install`.
4. Set **Start Command** to `npm start`.
5. Add environment variables in Render's Environment settings. At minimum, set a strong `ADMIN_KEY`; add provider keys to enable the corresponding live features.
6. If using PostgreSQL, create or connect a database and set `DATABASE_URL`. Set `DATABASE_SSL=true` if required by the database provider.
7. Deploy and verify `/api/health`.

## Admin security

The admin API requires the `x-admin-key` request header. Use a long random secret for `ADMIN_KEY`, keep it private, and do not place it in public frontend code. The admin page asks for the key in the browser and sends it to the protected API.

## Current scope and limitations

- Basic public dashboard; no member registration or personal portfolio accounts.
- No trade execution, deposits, withdrawals or payment processing.
- Cryptocurrency quotes are available, but cryptocurrency historical charts are not connected in this version.
- Quote caching is in-memory and resets when the server restarts.
- Provider limits and data freshness are determined by third-party services.
