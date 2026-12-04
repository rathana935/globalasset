
const $ = s => document.querySelector(s);

let assets = [];
let activeKind = "All";
let chart;

const money = n =>
  Number.isFinite(Number(n))
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: Number(n) < 1 ? 6 : 2
      }).format(Number(n))
    : "—";

const pct = n =>
  Number.isFinite(Number(n))
    ? `${Number(n) >= 0 ? "+" : ""}${Number(n).toFixed(2)}%`
    : "—";

const safe = s =>
  String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

async function api(url) {
  const r = await fetch(url);
  const d = await r.json();

  if (!r.ok) {
    throw new Error(d.error || "Request failed");
  }

  return d;
}

function updateMetric(id, asset) {
  const price = $(id + "Price");
  const change = $(id + "Change");

  price.textContent = asset ? money(asset.price) : "—";
  change.textContent = asset ? pct(asset.change24h) : "Unavailable";

  change.className =
    "change " +
    (asset && asset.change24h < 0
      ? "down"
      : asset && asset.change24h == null
      ? "neutral"
      : "");
}

function renderRows() {
  const q = $("#assetSearch").value.toLowerCase();

  const filtered = assets.filter(a =>
    (activeKind === "All" || a.kind === activeKind) &&
    `${a.name} ${a.ticker} ${a.kind}`.toLowerCase().includes(q)
  );

  $("#assetRows").innerHTML = filtered.length
    ? filtered.map(a => `
      <tr>
        <td>
          <div class="asset-name">
            <span class="coin">${safe(a.icon || a.ticker.slice(0, 2))}</span>
            ${safe(a.name)}
            <span class="sub">${safe(a.ticker)}</span>
          </div>
        </td>
        <td>${safe(a.kind)}</td>
        <td class="right">${money(a.price)}</td>
        <td class="right">
          <span class="change ${
            a.change24h < 0 ? "down" :
            a.change24h == null ? "neutral" : ""
          }">${pct(a.change24h)}</span>
        </td>
        <td>
          ${safe(a.source || "—")}
          ${a.error ? `<span title="${safe(a.error)}"> · unavailable</span>` : ""}
        </td>
      </tr>
    `).join("")
    : `<tr><td colspan="5" class="empty">No matching assets found.</td></tr>`;
}

async function loadMarkets() {
  $("#refresh").disabled = true;
  $("#updated").textContent = "Refreshing provider quotes…";

  try {
    const d = await api("/api/market/assets");

    assets = d.assets || [];

    updateMetric("#gold", assets.find(a => a.id === "gold"));
    updateMetric("#btc", assets.find(a => a.id === "bitcoin"));
    updateMetric("#sp", assets.find(a => a.id === "sp500"));
    updateMetric("#eur", assets.find(a => a.id === "eurusd"));

    renderRows();

    $("#updated").textContent =
      `Last checked ${new Date(d.updatedAt).toLocaleString()} · Auto-refresh every 60 seconds`;

    if (!assets.some(a => a.price != null)) {
      $("#updated").textContent +=
        " · Add provider API keys to enable live quotes.";
    }

    await loadChart($("#chartAsset").value);

  } catch (e) {
    $("#updated").textContent = e.message;
    $("#assetRows").innerHTML =
      `<tr><td colspan="5" class="empty">${safe(e.message)}</td></tr>`;
  } finally {
    $("#refresh").disabled = false;
  }
}

async function loadChart(id) {
  const a = assets.find(x => x.id === id);

  $("#chartTitle").textContent =
    a ? `${a.name} · ${a.ticker}` : "Price history";

  $("#chartPrice").textContent = a ? money(a.price) : "—";

  const map = {
    apple: "AAPL",
    nvidia: "NVDA",
    microsoft: "MSFT",
    sp500: "SPX",
    gold: "XAU/USD",
    oil: "WTI",
    eurusd: "EUR/USD",
    gbpusd: "GBP/USD",
    usdjpy: "USD/JPY"
  };

  const symbol = map[id];

  if (!symbol) {
    $("#chartMessage").textContent =
      "Select a supported stock, index, commodity or forex asset to view historical prices. Crypto quotes are available above; crypto history is not connected yet.";

    if (chart) {
      chart.destroy();
      chart = null;
    }

    return;
  }

  try {
    const d = await api(
      `/api/market/history/${encodeURIComponent(symbol)}?interval=1day&outputsize=30`
    );

    const labels = d.values.map(v => v.time);
    const values = d.values.map(v => v.close);

    if (chart) chart.destroy();

    chart = new Chart($("#priceChart"), {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: symbol,
          data: values,
          borderColor: "#3478f6",
          backgroundColor: "rgba(52,120,246,.13)",
          fill: true,
          tension: .3,
          pointRadius: 0,
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: { ticks: { maxTicksLimit: 6 } },
          y: { ticks: { maxTicksLimit: 5 } }
        }
      }
    });

    $("#chartMessage").textContent =
      "Historical daily prices supplied by Twelve Data.";

  } catch (e) {
    $("#chartMessage").textContent = e.message;

    if (chart) {
      chart.destroy();
      chart = null;
    }
  }
}

async function convert() {
  const amount = Number($("#amount").value);
  const from = $("#from").value;
  const to = $("#to").value;

  $("#convert").disabled = true;
  $("#convertMessage").textContent =
    "Fetching current exchange rate…";

  try {
    const d = await api(
      `/api/market/convert?amount=${encodeURIComponent(amount)}&from=${from}&to=${to}`
    );

    $("#result").value =
      Number(d.result).toLocaleString("en-US", {
        maximumFractionDigits: 4
      });

    $("#convertMessage").textContent =
      `1 ${from} = ${Number(d.rate).toFixed(6)} ${to} · Source: ${d.source}`;

  } catch (e) {
    $("#result").value = "—";
    $("#convertMessage").textContent = e.message;
  } finally {
    $("#convert").disabled = false;
  }
}

async function loadNews() {
  try {
    const d = await api("/api/market/news");

    $("#newsList").innerHTML = d.articles.length
      ? d.articles.slice(0, 9).map(n => `
        <article class="panel news-card">
          <a href="${safe(n.url)}" target="_blank" rel="noopener noreferrer">
            ${safe(n.headline)}
          </a>
          <p>
            ${safe((n.summary || "").slice(0, 180))}
            ${(n.summary || "").length > 180 ? "…" : ""}
          </p>
          <small>
            ${safe(n.source || "News")} ·
            ${n.datetime ? new Date(n.datetime).toLocaleDateString() : ""}
          </small>
        </article>
      `).join("")
      : `<div class="panel sub">No headlines available.</div>`;

  } catch (e) {
    $("#newsList").innerHTML =
      `<div class="panel sub">${safe(e.message)}. Configure FINNHUB_API_KEY to display headlines.</div>`;
  }
}

$("#theme").addEventListener("click", () => {
  document.body.classList.toggle("dark");

  $("#theme").textContent =
    document.body.classList.contains("dark") ? "☀" : "☾";
});

document.querySelectorAll("#marketTabs .tab").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll("#marketTabs .tab")
      .forEach(x => x.classList.remove("active"));

    b.classList.add("active");
    activeKind = b.dataset.kind;

    renderRows();
  });
});

$("#assetSearch").addEventListener("input", renderRows);
$("#refresh").addEventListener("click", loadMarkets);

$("#swap").addEventListener("click", () => {
  const a = $("#from");
  const b = $("#to");
  const v = a.value;

  a.value = b.value;
  b.value = v;

  convert();
});

$("#convert").addEventListener("click", convert);

$("#chartAsset").addEventListener("change", () => {
  loadChart($("#chartAsset").value);
});

loadMarkets();
loadNews();

setInterval(loadMarkets, 60000);
