(() => {
  const $ = s => document.querySelector(s);
  const config = window.GLOBALASSET_CONFIG || {};
  const API_BASE = String(config.API_BASE || "").replace(/\/$/, "");
  const isPages = location.hostname.endsWith("github.io");
  let assets = [], activeKind = "All", chart = null, activeRange = "1D", marketsLoading = false;
  const ranges = { "1D":["1h",24], "1W":["1day",7], "1M":["1day",30], "1Y":["1week",52], "ALL":["1month",120] };
  const money=(n,c="USD")=>Number.isFinite(Number(n))?new Intl.NumberFormat("en-US",{style:"currency",currency:/^[A-Z]{3}$/.test(c)?c:"USD",maximumFractionDigits:Number(n)<1?6:2}).format(Number(n)):"—";
  const assetPrice=a=>{if(!a||!Number.isFinite(Number(a.price)))return "—";if(a.kind==="Forex"){const quote=String(a.ticker||"").split("/")[1]||a.currency||"USD";return Number(a.price).toFixed(quote==="JPY"?3:4)+" "+quote;}return money(a.price,a.currency||"USD");};
  const statusLabel=s=>({DELAYED:"Delayed / unverified",EOD:"End-of-day close",STALE:"Cached / stale",LAST_CLOSE:"Last session close",LAST_AVAILABLE:"Last available quote",UNAVAILABLE:"Unavailable"}[s]||s||"Timing unverified");
  const periodLabel=a=>a?.changePeriod==="24-hour"?"24h":a?.changePeriod==="since previous close"?"Since prior close":a?.changePeriod||"Period not specified";
  const pct=n=>n!==null&&n!==undefined&&n!==""&&Number.isFinite(Number(n))?(Number(n)>=0?"+":"")+Number(n).toFixed(2)+"%":"—";
  const numeric=n=>n!==null&&n!==undefined&&n!==""&&Number.isFinite(Number(n))?Number(n):null;
  const safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const logoUrls={bitcoin:"https://cdn.simpleicons.org/bitcoin/F7931A",ethereum:"https://cdn.simpleicons.org/ethereum/627EEA",solana:"https://cdn.simpleicons.org/solana/9945FF",apple:"https://cdn.simpleicons.org/apple/FFFFFF",nvidia:"https://cdn.simpleicons.org/nvidia/76B900",microsoft:"https://cdn.simpleicons.org/microsoft/F25022"};
  function logoMarkup(a){
    const id=String(a.id||"").toLowerCase();
    if(id==="eurusd")return '<span class="asset-logo forex-logo"><img src="https://flagcdn.com/w40/eu.png" alt="EU"><img src="https://flagcdn.com/w40/us.png" alt="US"></span>';
    if(id==="gbpusd")return '<span class="asset-logo forex-logo"><img src="https://flagcdn.com/w40/gb.png" alt="UK"><img src="https://flagcdn.com/w40/us.png" alt="US"></span>';
    if(id==="usdjpy")return '<span class="asset-logo forex-logo"><img src="https://flagcdn.com/w40/us.png" alt="US"><img src="https://flagcdn.com/w40/jp.png" alt="Japan"></span>';
    const fallback=({sp500:"SPY",gold:"Au",oil:"🛢"})[id]||String(a.icon||a.ticker||"?").slice(0,3);
    const url=logoUrls[id], cls="asset-logo "+(id==="gold"?"gold-logo ":"")+(id==="sp500"?"spy-logo":"");
    return '<span class="'+cls+'">'+(url?'<img src="'+url+'" alt="'+safe(a.name)+' logo" loading="lazy" onerror="this.hidden=true;this.nextElementSibling.hidden=false">':'')+'<span '+(url?'hidden':'')+'>'+safe(fallback)+'</span></span>';
  }
  async function api(path){
    if(isPages&&!API_BASE)throw new Error("Backend not connected. Add the Render URL in js/config.js.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const r=await fetch(API_BASE+path,{headers:{Accept:"application/json"},signal:controller.signal});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||"Market service returned HTTP "+r.status);
      return d;
    } catch(error) {
      if(error.name==="AbortError")throw new Error("The market service took too long to respond. Please retry.");
      throw error;
    } finally { clearTimeout(timeout); }
  }
  function renderTicker(){
    const track=$("#tickerTrack");if(!track)return;
    if(!assets.length){track.innerHTML='<div class="ticker-group"><span class="ticker-loading">Market data currently unavailable</span></div><div class="ticker-group" aria-hidden="true"></div>';return;}
    const items=assets.map(a=>{
      const price=assetPrice(a);
      const change=a.price!=null?pct(a.change24h):"Unavailable";
      const tone=a.price==null||a.change24h==null?"neutral":a.change24h<0?"down":"up";
      return '<span class="ticker-item">'+logoMarkup(a)+'<span class="ticker-name">'+safe((a.name+(a.instrumentType?" · "+a.instrumentType:"")).toUpperCase())+'</span><span class="ticker-price">'+safe(price)+'</span><span class="ticker-change '+tone+'">'+safe(change)+'</span></span>';
    }).join("");
    track.innerHTML='<div class="ticker-group">'+items+'</div><div class="ticker-group" aria-hidden="true">'+items+'</div>';
  }
  function renderMarketIntel(){
    const valid=assets.filter(a=>numeric(a.price)!==null&&numeric(a.change24h)!==null);
    const movers=$("#moversList"),heat=$("#assetHeatmap");
    if(movers){
      const leaders=valid.filter(a=>numeric(a.change24h)>0).sort((a,b)=>numeric(b.change24h)-numeric(a.change24h)).slice(0,3);
      const laggards=valid.filter(a=>numeric(a.change24h)<0).sort((a,b)=>numeric(a.change24h)-numeric(b.change24h)).slice(0,3);
      const row=a=>'<div class="mover-row" role="button" tabindex="0" data-asset-id="'+safe(a.id)+'" title="Select '+safe(a.name)+' in the price chart">'+logoMarkup(a)+'<span class="mover-name"><b>'+safe(a.name)+'</b><small>'+safe(a.ticker)+'</small></span><span class="mover-value '+(numeric(a.change24h)>=0?'up':'down')+'">'+safe(pct(a.change24h))+'</span></div>';
      movers.innerHTML=valid.length?'<div class="mover-column"><div class="mover-label positive-label">TOP GAINERS</div>'+(leaders.length?leaders.map(row).join(""):'<p class="empty">No positive movers right now.</p>')+'</div><div class="mover-column"><div class="mover-label negative-label">TOP LOSERS</div>'+(laggards.length?laggards.map(row).join(""):'<p class="empty">No negative movers right now.</p>')+'</div>':'<p class="empty">No comparable quotes available.</p>';
    }
    if(heat){
      const maxAbs=Math.max(1,...assets.map(a=>Math.abs(numeric(a.change24h)??0)));
      heat.innerHTML=assets.length?assets.map(a=>{
        const n=numeric(a.change24h),hasQuote=numeric(a.price)!==null&&n!==null,tone=!hasQuote?"flat":n>=0?"positive":"negative";
        return '<div class="heat-tile '+tone+'" role="button" tabindex="0" data-asset-id="'+safe(a.id)+'" title="'+safe(a.name)+' · '+(hasQuote?safe(pct(n)):"Quote unavailable")+'"><span>'+safe(a.ticker)+'</span><b>'+(hasQuote?safe(pct(n)):"—")+'</b><i style="width:'+(hasQuote?Math.round(Math.abs(n)/maxAbs*100):0)+'%"></i></div>';
      }).join(""):'<p class="empty">No market data available.</p>';
    }
    const status=$("#usMarketStatus");
    if(status){
      const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"short",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date());
      const get=t=>parts.find(p=>p.type===t)?.value;
      const day=get("weekday"),hour=Number(get("hour")),minute=Number(get("minute")),mins=hour*60+minute;
      const weekday=!["Sat","Sun"].includes(day),open=weekday&&mins>=570&&mins<960;
      status.textContent=open?"Open · regular session":"Closed · regular session";
      status.className=open?"market-open":"market-closed";
    }
  }
  function renderExplorer(){
    const select=$("#plAsset"),current=select?.value||"";
    if(select){select.innerHTML='<option value="">Choose an asset</option>'+assets.map(a=>'<option value="'+safe(a.id)+'">'+safe(a.name)+' ('+safe(a.ticker)+')</option>').join("");if(assets.some(a=>a.id===current))select.value=current;else if(assets.length)select.value=assets[0].id;}
    const valid=assets.filter(a=>numeric(a.price)!==null&&numeric(a.change24h)!==null);
    const gainers=valid.filter(a=>numeric(a.change24h)>0).sort((a,b)=>numeric(b.change24h)-numeric(a.change24h)).slice(0,3);
    const losers=valid.filter(a=>numeric(a.change24h)<0).sort((a,b)=>numeric(a.change24h)-numeric(b.change24h)).slice(0,3);
    const target=$("#explorerMovers");
    if(target)target.innerHTML=valid.length?'<div class="mini-mover-columns"><div><b class="positive-label">Top gainers</b>'+gainers.map(a=>'<div class="mini-mover"><span>'+safe(a.ticker)+'</span><b class="up">'+safe(pct(a.change24h))+'</b></div>').join("")+'</div><div><b class="negative-label">Top losers</b>'+losers.map(a=>'<div class="mini-mover"><span>'+safe(a.ticker)+'</span><b class="down">'+safe(pct(a.change24h))+'</b></div>').join("")+'</div></div>':'<span class="empty">No comparable quotes available.</span>';
    calculateProfitLoss();
  }
  function calculateProfitLoss(){
    const asset=assets.find(a=>a.id===$("#plAsset")?.value),entry=numeric($("#plEntry")?.value),qty=numeric($("#plQuantity")?.value),price=numeric(asset?.price);
    $("#plCurrent").textContent=price===null?"Quote unavailable":money(price,asset?.currency||"USD");
    if(entry===null||qty===null||entry<=0||qty<=0||price===null){$("#plValue").textContent="—";$("#plCost").textContent="—";$("#plProfit").textContent="Enter purchase price and quantity";$("#plProfit").className="";return;}
    const cost=entry*qty,value=price*qty,profit=value-cost,change=cost?profit/cost*100:0;
    $("#plValue").textContent=money(value,asset?.currency||"USD");$("#plCost").textContent=money(cost,asset?.currency||"USD");
    $("#plProfit").textContent=(profit>=0?"+":"")+money(profit,asset?.currency||"USD")+" ("+(change>=0?"+":"")+change.toFixed(2)+"%)";$("#plProfit").className=profit>=0?"up":"down";
  }
  function populateAssetTool(){
    const kind=$("#assetKindTool")?.value||"All",select=$("#assetToolSelect"),previous=select?.value;if(!select)return;
    const list=assets.filter(a=>["Stocks","Crypto","Commodities"].includes(a.kind)&&(kind==="All"||a.kind===kind));
    select.innerHTML='<option value="">Choose an asset</option>'+list.map(a=>'<option value="'+safe(a.id)+'">'+safe(a.name)+' ('+safe(a.ticker)+')</option>').join("");
    if(list.some(a=>a.id===previous))select.value=previous;else if(list.length)select.value=list[0].id;
  }
  async function calculateAssetValue(){
    const asset=assets.find(a=>a.id===$("#assetToolSelect")?.value),quantity=numeric($("#assetToolQuantity")?.value),currency=$("#assetToolCurrency")?.value||"USD";
    const out=$("#assetToolResult"),msg=$("#assetToolMessage"),price=numeric(asset?.price);
    if(!asset||quantity===null||quantity<=0||price===null){out.textContent="Choose an asset with an available quote and enter a quantity greater than zero.";return;}
    const nativeValue=price*quantity,sourceCurrency=asset.currency||"USD";
    out.textContent="Calculating with the latest available quote…";msg.textContent="Checking the market quote and exchange rate.";
    try{
      let finalValue=nativeValue,rateText="";
      if(sourceCurrency!==currency){const d=await api("/api/market/convert?amount="+encodeURIComponent(nativeValue)+"&from="+encodeURIComponent(sourceCurrency)+"&to="+encodeURIComponent(currency));finalValue=Number(d.result);rateText=" · FX source: "+d.source;}
      out.innerHTML='<span>'+safe(quantity.toLocaleString("en-US"))+' × '+safe(money(price,sourceCurrency))+'</span><strong>'+safe(money(finalValue,currency))+'</strong>';
      msg.textContent="Based on "+asset.name+" quote from "+(asset.source||"market provider")+(asset.updatedAt?" · quote updated "+new Date(asset.updatedAt).toLocaleString():"")+rateText+". Excludes fees and taxes.";
    }catch(e){out.textContent="Asset value: "+money(nativeValue,sourceCurrency);msg.textContent="Could not convert to "+currency+": "+e.message+" The value above is in "+sourceCurrency+".";}
  }
  function updateMetric(id,a){
    const p=$(id+"Price"),c=$(id+"Change");
    p.textContent=assetPrice(a);
    c.textContent=a?.price!=null?(statusLabel(a.quoteStatus)+" · "+pct(a.change24h)+" · "+periodLabel(a)):(a?.error||"Quote unavailable");
    c.className="metric-change "+(a?.change24h<0?"down":a?.price==null||a?.change24h==null?"neutral":"up");
  }
  function sortedAssets(list){
    const mode=$("#assetSort")?.value||"default",copy=[...list];
    const compare=(a,b,key,direction)=>{const av=numeric(a[key]),bv=numeric(b[key]);if(av===null&&bv===null)return 0;if(av===null)return 1;if(bv===null)return -1;return direction*(av-bv);};
    if(mode==="changeDesc")copy.sort((a,b)=>compare(a,b,"change24h",-1));if(mode==="changeAsc")copy.sort((a,b)=>compare(a,b,"change24h",1));if(mode==="priceDesc")copy.sort((a,b)=>compare(a,b,"price",-1));if(mode==="nameAsc")copy.sort((a,b)=>String(a.name).localeCompare(String(b.name)));
    return copy;
  }
  function renderRows(){
    const q=($("#assetSearch")?.value||"").toLowerCase();
    const list=sortedAssets(assets.filter(a=>(activeKind==="All"||a.kind===activeKind)&&(a.name+" "+a.ticker+" "+a.kind).toLowerCase().includes(q)));
    $("#assetRows").innerHTML=list.length?list.map(a=>'<tr><td><div class="asset-name">'+logoMarkup(a)+'<span><b>'+safe(a.name)+'</b><small>'+safe(a.ticker)+'</small></span></div></td><td><span class="type-pill">'+safe(a.kind)+(a.instrumentType?" · "+safe(a.instrumentType):"")+'</span></td><td class="right price-cell">'+(a.price!=null?assetPrice(a):"—")+'</td><td class="right"><span class="table-change '+(a.change24h<0?"down":a.change24h==null?"neutral":"up")+'">'+(a.price!=null?pct(a.change24h)+'<small class="source-note"> · '+safe(periodLabel(a))+'</small>':"—")+'</span></td><td class="source-col">'+safe(a.source||"—")+(a.quoteStatus?'<small class="source-note"> · Status: '+safe(statusLabel(a.quoteStatus))+'</small>':"")+(a.isStale?'<small class="unavailable"> · Cached / stale quote</small>':"")+(a.updatedAt?'<small class="source-note"> · Quote time: '+safe(new Date(a.updatedAt).toLocaleString())+'</small>':"")+(a.warning?'<small class="source-note"> · '+safe(a.warning)+'</small>':"")+(a.error?'<small class="unavailable"> · '+safe(a.error)+'</small>':"")+'</td></tr>').join(""):'<tr><td colspan="5" class="empty">No matching assets found.</td></tr>';
  }
  async function loadMarkets(refreshChart=true){
    if(marketsLoading)return;
    marketsLoading=true;
    $("#refresh").disabled=true;$("#updated").textContent="Connecting to market providers…";
    try{
      const d=await api("/api/market/assets");assets=d.assets||[];
      renderTicker();renderMarketIntel();renderExplorer();populateAssetTool();
      updateMetric("#gold",assets.find(a=>a.id==="gold"));updateMetric("#btc",assets.find(a=>a.id==="bitcoin"));updateMetric("#sp",assets.find(a=>a.id==="sp500"));updateMetric("#eur",assets.find(a=>a.id==="eurusd"));renderRows();
      const count=assets.filter(a=>numeric(a.price)!==null).length;
      $("#updated").textContent="Data checked "+new Date(d.checkedAt||Date.now()).toLocaleString()+" · "+count+" of "+assets.length+" assets have quotes";
      $("#dataNotice").classList.toggle("warning",count<assets.length);
      const delayed=assets.filter(a=>a.quoteStatus==="DELAYED").length;
      const eod=assets.filter(a=>a.quoteStatus==="EOD").length;
      const stale=assets.filter(a=>a.quoteStatus==="STALE"||a.isStale).length;
      if(delayed)$("#updated").textContent+=" · "+delayed+" delayed/unverified quotes";
      if(eod)$("#updated").textContent+=" · "+eod+" end-of-day quotes";
      if(stale)$("#updated").textContent+=" · "+stale+" stale quotes";
      if(!count)$("#updated").textContent+=" · Market providers unavailable; retry later.";
      if(refreshChart)await loadChart($("#chartAsset").value);
    }catch(e){
      $("#updated").textContent=e.message;assets=[];renderTicker();renderMarketIntel();renderExplorer();populateAssetTool();
      ["#gold","#btc","#sp","#eur"].forEach(id=>updateMetric(id,null));
      $("#assetRows").innerHTML='<tr><td colspan="5" class="empty">'+safe(e.message)+'</td></tr>';
      $("#chartStatus").textContent="Quote unavailable";$("#chartEmpty").hidden=false;
      if(chart){chart.destroy();chart=null;}
    }finally{marketsLoading=false;$("#refresh").disabled=false;}
  }
  async function loadChart(id){
    const a=assets.find(x=>x.id===id),names={gold:["Gold","XAU/USD"],apple:["Apple","AAPL"],nvidia:["NVIDIA","NVDA"],microsoft:["Microsoft","MSFT"],sp500:["S&P 500 ETF proxy","SPY"],oil:["Crude Oil","WTI"],eurusd:["Euro / US Dollar","EUR/USD"],gbpusd:["British Pound / US Dollar","GBP/USD"],usdjpy:["US Dollar / Japanese Yen","USD/JPY"]};
    const name=a?.name||names[id]?.[0]||"Market asset",ticker=a?.ticker||names[id]?.[1]||"";
    $("#chartTitle").textContent=name+" · "+ticker;$("#chartPrice").textContent=a?.price!=null?money(a.price,a.currency||"USD"):"—";
    $("#chartStatus").textContent="Loading "+activeRange+" historical data…";
    const [interval,size]=ranges[activeRange];
    const descriptions={"1D":"Intraday · hourly observations","1W":"1 week · daily observations","1M":"1 month · daily observations","1Y":"1 year · weekly observations","ALL":"Long-term · monthly observations"};
    try{
      const d=await api("/api/market/history/"+encodeURIComponent(id)+"?interval="+interval+"&outputsize="+size),vals=d.values||[];
      if(!vals.length)throw new Error("No historical data returned.");
      $("#chartEmpty").hidden=true;if(chart)chart.destroy();
      const intraday=interval==="1h"||interval==="30min"||interval==="15min"||interval==="5min"||interval==="1min";
      const dateLabel=value=>{const date=new Date(value);if(Number.isNaN(date.getTime()))return String(value);return intraday?date.toLocaleString(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});};
      chart=new Chart($("#priceChart"),{type:"line",data:{labels:vals.map(v=>dateLabel(v.time)),datasets:[{data:vals.map(v=>Number(v.close)),borderColor:"#c9a45c",backgroundColor:"rgba(201,164,92,.12)",fill:true,tension:.25,pointRadius:0,borderWidth:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{title:items=>items.length?items[0].label:""}}},interaction:{mode:"index",intersect:false},scales:{x:{grid:{display:false},ticks:{maxTicksLimit:5,color:"#8792a3",font:{size:10}}},y:{grid:{color:"rgba(130,145,165,.13)"},ticks:{maxTicksLimit:5,color:"#8792a3",font:{size:10}}}}}});
      $("#chartStatus").textContent="Historical source · "+(d.source||"Provider not identified")+(d.isStale?" · cached data":"");
      $("#chartMessage").textContent=descriptions[activeRange]+" · "+(d.source||"Unknown source")+" · "+vals.length+" observations · Last observation: "+(d.updatedAt?new Date(d.updatedAt).toLocaleString():"not supplied")+(d.warning?" · "+d.warning:"");
    }catch(e){
      $("#chartStatus").textContent="Historical data unavailable";
      $("#chartEmpty").hidden=false;$("#chartEmpty").textContent=e.message;$("#chartMessage").textContent="No reliable historical series could be loaded for this interval.";
      if(chart){chart.destroy();chart=null;}
    }
  }
  async function convert(){
    const amount=Number($("#amount").value),from=$("#from").value,to=$("#to").value;
    if(!Number.isFinite(amount)||amount<0){$("#convertMessage").textContent="Enter a valid amount.";return;}
    $("#convert").disabled=true;$("#convertMessage").textContent="Requesting a verified reference exchange rate…";
    try{const d=await api("/api/market/convert?amount="+encodeURIComponent(amount)+"&from="+from+"&to="+to);$("#result").value=Number(d.result).toLocaleString("en-US",{maximumFractionDigits:4});$("#convertMessage").textContent="1 "+from+" = "+Number(d.rate).toFixed(6)+" "+to+" · Source: "+d.source+(d.warning?" · "+d.warning:"");}
    catch(e){$("#result").value="—";$("#convertMessage").textContent=e.message;}
    finally{$("#convert").disabled=false;}
  }
  async function loadNews(){
    try{const d=await api("/api/market/news"),items=d.articles||[];$("#newsList").innerHTML=items.length?items.slice(0,6).map(n=>'<article class="surface news-card"><div class="news-source">'+safe(n.source||"Market news")+'</div><a href="'+safe(n.url)+'" target="_blank" rel="noopener noreferrer">'+safe(n.headline)+'</a><p>'+safe((n.summary||"").slice(0,150))+((n.summary||"").length>150?"…":"")+'</p><small>'+(n.datetime?new Date(n.datetime).toLocaleDateString():"")+'</small></article>').join(""):'<div class="surface news-placeholder">No headlines available from the connected provider.</div>';}
    catch(e){$("#newsList").innerHTML='<div class="surface news-placeholder">'+safe(e.message)+'</div>';}
  }
  $("#theme").addEventListener("click",()=>{document.body.classList.toggle("light-theme");$("#theme").textContent=document.body.classList.contains("light-theme")?"☾":"☀";});
  $("#menuToggle").addEventListener("click",()=>document.querySelector(".main-nav").classList.toggle("open"));
  document.querySelectorAll("#marketTabs .tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("#marketTabs .tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");activeKind=b.dataset.kind;renderRows();}));
  document.querySelectorAll("#rangeTabs .range").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("#rangeTabs .range").forEach(x=>x.classList.remove("active"));b.classList.add("active");activeRange=b.dataset.range;loadChart($("#chartAsset").value);}));
  function openAssetChart(id){const select=$("#chartAsset");if(!select||![...select.options].some(option=>option.value===id))return;select.value=id;loadChart(id);document.querySelector(".chart-surface")?.scrollIntoView({behavior:"smooth",block:"center"});}
  document.addEventListener("click",event=>{const target=event.target.closest("[data-asset-id]");if(target)openAssetChart(target.dataset.assetId);});
  document.addEventListener("keydown",event=>{if((event.key==="Enter"||event.key===" ")&&event.target.matches("[data-asset-id][role=button]")){event.preventDefault();openAssetChart(event.target.dataset.assetId);}});
  $("#assetKindTool").addEventListener("change",populateAssetTool);$("#assetToolCalculate").addEventListener("click",calculateAssetValue);
  $("#explorerSearch").addEventListener("input",()=>{$("#assetSearch").value=$("#explorerSearch").value;renderRows();});$("#plAsset").addEventListener("change",calculateProfitLoss);$("#plEntry").addEventListener("input",calculateProfitLoss);$("#plQuantity").addEventListener("input",calculateProfitLoss);
  $("#assetSort").addEventListener("change",renderRows);$("#assetSearch").addEventListener("input",renderRows);$("#searchForm").addEventListener("submit",e=>{e.preventDefault();$("#markets").scrollIntoView({behavior:"smooth"});renderRows();});
  $("#refresh").addEventListener("click",loadMarkets);$("#swap").addEventListener("click",()=>{const a=$("#from"),b=$("#to"),v=a.value;a.value=b.value;b.value=v;});
  $("#convert").addEventListener("click",convert);$("#chartAsset").addEventListener("change",()=>loadChart($("#chartAsset").value));

  // Load recent posts from the connected Blogger site via its public JSONP feed.
  function loadBloggerFeed(targetId,blogHome,callbackName){
    const target=$("#"+targetId);
    if(!target)return;
    window[callbackName]=function(payload){
      const entries=payload&&payload.feed&&payload.feed.entry?payload.feed.entry:[];
      if(!entries.length){target.innerHTML='<div class="surface blogger-empty">No published articles were returned yet. Visit the original blog to browse all posts.</div>';return;}
      const cards=entries.slice(0,6).map(entry=>{
        const title=entry.title&&entry.title.$t?entry.title.$t:"Untitled article";
        const linkEntry=(entry.link||[]).find(item=>item.rel==="alternate"&&item.type==="text/html");
        let url=linkEntry&&linkEntry.href?linkEntry.href:blogHome;
        try{const parsedUrl=new URL(url);if(parsedUrl.protocol!=="https:"||parsedUrl.hostname!==new URL(blogHome).hostname)url=blogHome;}catch(_){url=blogHome;}
        let summary=entry.summary&&entry.summary.$t?entry.summary.$t:(entry.content&&entry.content.$t?entry.content.$t:"");
        summary=summary.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g," ").trim();
        const date=entry.published&&entry.published.$t?new Date(entry.published.$t):null;
        const dateText=date&&!Number.isNaN(date.getTime())?date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):"Blogger article";
        const thumb=entry.media$thumbnail&&entry.media$thumbnail.url?entry.media$thumbnail.url.replace(/\/s\d+(?:-[^/]*)?\//,"/s1600/"):"";
        const image=thumb?'<img class="blogger-post-thumb" src="'+safe(thumb)+'" alt="" loading="lazy">':'<div class="blogger-post-thumb sprite-blog" aria-hidden="true"></div>';
        return '<article class="blogger-post-card">'+image+'<div class="blogger-post-body"><div class="blogger-post-date">'+safe(dateText)+'</div><a class="blogger-post-title" href="'+safe(url)+'" target="_blank" rel="noopener noreferrer">'+safe(title)+'</a><p class="blogger-post-summary">'+safe(summary.slice(0,165))+(summary.length>165?"…":"")+'</p><a class="blogger-post-link" href="'+safe(url)+'" target="_blank" rel="noopener noreferrer">Continue reading on Blogger →</a></div></article>';
      }).join("");
      target.innerHTML=cards;
    };
    const script=document.createElement("script");
    script.src=blogHome+"feeds/posts/default?alt=json-in-script&max-results=6&orderby=published&callback="+callbackName;
    script.onerror=()=>{target.innerHTML='<div class="surface blogger-empty">The Blogger feed could not be loaded right now. Please try again later or visit the original blog.</div>';};
    document.head.appendChild(script);
  }


  loadMarkets();loadNews();
  loadBloggerFeed("marketBloggerFeed","https://cryptoforexgoldnews.blogspot.com/","globalAssetMarketBlogCallback");
  loadBloggerFeed("bloggerFeed","https://dailytechnologyhotnews.blogspot.com/","globalAssetTechBlogCallback");
  setInterval(()=>loadMarkets(false),60000);
})();