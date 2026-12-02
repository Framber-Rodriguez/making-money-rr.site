/* Making Money · live market feed
 * Crypto: Kraken public REST history + WebSocket candles (tick by tick, no key).
 * Gold, forex, indices and stocks are covered by the Making Money TradingView
 * indicator (tradingview/making-money-signal-desk.pine), which uses TradingView's data.
 */
(() => {
 const C=(id,name,ws,rest)=>({id,name,group:'Crypto',source:'kraken',ws,rest});
 const MARKETS=[
  C('BTCUSD','Bitcoin · BTC/USD','BTC/USD','XBTUSD'),C('ETHUSD','Ethereum · ETH/USD','ETH/USD','ETHUSD'),C('SOLUSD','Solana · SOL/USD','SOL/USD','SOLUSD'),C('XRPUSD','XRP · XRP/USD','XRP/USD','XRPUSD'),C('DOGEUSD','Dogecoin · DOGE/USD','DOGE/USD','XDGUSD'),C('ADAUSD','Cardano · ADA/USD','ADA/USD','ADAUSD'),C('LTCUSD','Litecoin · LTC/USD','LTC/USD','LTCUSD'),C('LINKUSD','Chainlink · LINK/USD','LINK/USD','LINKUSD'),C('AVAXUSD','Avalanche · AVAX/USD','AVAX/USD','AVAXUSD')
 ];
 const byId=id=>MARKETS.find(m=>m.id===id);
 /* Merge a price tick into candles (pure, exported for tests). */
 function applyTick(rows,price,time,minutes){
  const ms=minutes*60000,bucket=Math.floor(time/ms)*ms,last=rows.at(-1);
  if(!Number.isFinite(price)||price<=0)return {rows,closed:false};
  if(last&&bucket<last.timestamp)return {rows,closed:false};
  if(last&&bucket===last.timestamp){last.high=Math.max(last.high,price);last.low=Math.min(last.low,price);last.close=price;return {rows,closed:false};}
  rows.push({timestamp:bucket,open:last?last.close:price,high:Math.max(price,last?last.close:price),low:Math.min(price,last?last.close:price),close:price});
  if(rows.length>6000)rows.shift();
  return {rows,closed:!!last};
 }
 function mergeCandle(rows,c){const i=rows.findIndex(r=>r.timestamp===c.timestamp);if(i>=0){rows[i]=c;return false;}if(rows.length&&c.timestamp<rows.at(-1).timestamp)return false;rows.push(c);if(rows.length>6000)rows.shift();return rows.length>1;}

 async function getJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(20000)});const j=await r.json().catch(()=>null);if(!j)throw Error('Data source returned '+r.status+'.');return j;}

 /* connect(market, minutes, handlers) → {stop()}
  * handlers.update(rows, {closed}) is called on every change: rows include the
  * live forming candle as the last element. */
 function connect(market,minutes,h){
  let stopped=false,socket=null,timers=[],rows=[];
  const status=(text,state='live')=>!stopped&&h.status?.(text,state);
  const later=(fn,ms)=>{const t=setTimeout(()=>{if(!stopped)fn();},ms);timers.push(t);return t;};
  const emit=closed=>!stopped&&rows.length&&h.update(rows,{closed});
  const fail=e=>!stopped&&h.error?.(e.message||String(e));

  async function kraken(){
   status('Loading history…','wait');
   const j=await getJSON('https://api.kraken.com/0/public/OHLC?pair='+market.rest+'&interval='+minutes);
   if(j.error?.length)throw Error('Kraken: '+j.error.join(', '));
   const key=Object.keys(j.result||{}).find(k=>k!=='last');
   rows=(j.result[key]||[]).map(r=>({timestamp:r[0]*1000,open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[6]}));
   emit(true);
   let delay=1000;
   const open=()=>{
    if(stopped)return;socket=new WebSocket('wss://ws.kraken.com/v2');
    socket.onopen=()=>{delay=1000;socket.send(JSON.stringify({method:'subscribe',params:{channel:'ohlc',symbol:[market.ws],interval:minutes,snapshot:false}}));};
    socket.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
     if(m.method==='subscribe'&&m.success===false)return fail(Error('Kraken stream refused: '+(m.error||'unknown')));
     if(m.channel!=='ohlc')return;let closed=false;
     for(const d of m.data||[]){if(d.symbol!==market.ws)continue;const c={timestamp:Date.parse(d.interval_begin),open:+d.open,high:+d.high,low:+d.low,close:+d.close,volume:+d.volume};if(Object.values(c).some(v=>!Number.isFinite(v)))continue;closed=mergeCandle(rows,c)||closed;}
     status('LIVE · Kraken stream');emit(closed);};
    socket.onclose=()=>{if(stopped)return;status('Reconnecting…','wait');later(open,delay);delay=Math.min(delay*2,20000);};
   };
   open();
  }

  kraken().catch(fail);
  return {stop(){stopped=true;timers.forEach(t=>{clearTimeout(t);clearInterval(t);});if(socket){socket.onclose=null;try{socket.close();}catch{}}}};
 }

 const api={MARKETS,byId,connect,applyTick,mergeCandle};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window!=='undefined')window.MMLiveFeed=api;
})();
