"use strict";
const CACHE_TTL = 3 * 60 * 1000;
const cache = new Map();
const TOKENS = {
  usdt:{id:"usdt",name:"Tether",symbol:"USDT",contract:"0xdAC17F958D2ee523a2206206994597C13D831ec7",coingeckoId:"tether"},
  usdc:{id:"usdc",name:"USD Coin",symbol:"USDC",contract:"0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",coingeckoId:"usd-coin"},
  weth:{id:"weth",name:"Wrapped Ether",symbol:"WETH",contract:"0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",coingeckoId:"weth"},
  link:{id:"link",name:"Chainlink",symbol:"LINK",contract:"0x514910771AF9Ca656af840dff83E8264EcF986CA",coingeckoId:"chainlink"},
  uni:{id:"uni",name:"Uniswap",symbol:"UNI",contract:"0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",coingeckoId:"uniswap"}
};
async function getPrices(){
  const ids=Object.values(TOKENS).map(t=>t.coingeckoId).join(",");
  const headers=process.env.COINGECKO_API_KEY?{"x-cg-demo-api-key":process.env.COINGECKO_API_KEY}:{};
  try{
    const r=await fetch("https://api.coingecko.com/api/v3/simple/price?ids="+encodeURIComponent(ids)+"&vs_currencies=usd",{headers,signal:AbortSignal.timeout(10000)});
    if(!r.ok)return {};
    return await r.json();
  }catch(_){return {};}
}
async function getHolders(tokenId){
  const token=TOKENS[String(tokenId||"").toLowerCase()];
  if(!token){const e=new Error("Unsupported token. Choose one of the listed Ethereum tokens.");e.statusCode=400;throw e;}
  const accessToken=process.env.BITQUERY_ACCESS_TOKEN;
  if(!accessToken){const e=new Error("On-chain analytics is not configured yet. Add BITQUERY_ACCESS_TOKEN in Render environment variables.");e.statusCode=503;throw e;}
  const key="holders:"+token.id, old=cache.get(key);
  if(old&&Date.now()-old.at<CACHE_TTL)return old.value;
  const query="query GlobalAssetTokenHolders { EVM(network: eth, dataset: combined) { Holders(where: { Currency: { SmartContract: { is: \""+token.contract+"\" } } } orderBy: { descending: Balance_Amount } limit: { count: 10 }) { Holder { Address } Balance { Amount } Currency { Name Symbol SmartContract } } } }";
  const headers={"Content-Type":"application/json","Authorization":"Bearer "+accessToken};
  if(process.env.BITQUERY_API_KEY)headers["X-API-KEY"]=process.env.BITQUERY_API_KEY;
  const response=await fetch("https://streaming.bitquery.io/graphql",{method:"POST",headers,body:JSON.stringify({query}),signal:AbortSignal.timeout(15000)});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||(payload.errors&&payload.errors.length)){
    const e=new Error(payload.errors?.[0]?.message||("Bitquery returned HTTP "+response.status));
    e.statusCode=response.status===401||response.status===403?502:503;throw e;
  }
  const rows=payload.data?.EVM?.Holders;
  if(!Array.isArray(rows)){const e=new Error("The on-chain provider returned an unexpected holder response.");e.statusCode=502;throw e;}
  const prices=await getPrices(), priceUsd=Number(prices[token.coingeckoId]?.usd);
  const holders=rows.map((row,index)=>{
    const balance=Number(row.Balance?.Amount);
    return {rank:index+1,address:String(row.Holder?.Address||""),balance:Number.isFinite(balance)?balance:null,usdValue:Number.isFinite(balance)&&Number.isFinite(priceUsd)?balance*priceUsd:null};
  }).filter(row=>row.address);
  const result={token:{id:token.id,name:token.name,symbol:token.symbol,contract:token.contract},network:"Ethereum",holders,priceUsd:Number.isFinite(priceUsd)?priceUsd:null,source:"Bitquery",priceSource:Number.isFinite(priceUsd)?"CoinGecko":null,updatedAt:new Date().toISOString(),note:"Indexed token balances. Wallet addresses may represent exchanges, custodians, contracts or other entities."};
  cache.set(key,{at:Date.now(),value:result});return result;
}
function status(){
  return {provider:"Bitquery",configured:Boolean(process.env.BITQUERY_ACCESS_TOKEN),network:"Ethereum",supportedTokens:Object.values(TOKENS).map(({id,name,symbol})=>({id,name,symbol})),message:process.env.BITQUERY_ACCESS_TOKEN?"Provider credentials are configured. Holder data loads on request.":"Add BITQUERY_ACCESS_TOKEN to the Render service environment to enable holder rankings."};
}
module.exports={getHolders,status};
