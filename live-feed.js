/* Making Money · live market feed
 * Crypto: Kraken public REST history + WebSocket candles (tick by tick, no key).
 * Metals, forex, stocks, ETFs, oil: Twelve Data history + live price stream,
 * using the user's own API key stored only in this browser. If the key's plan
 * has no streaming access, live prices are polled every few seconds instead.
 */
(() => {
 const C=(id,name,ws,rest)=>({id,name,group:'Crypto',source:'kraken',ws,rest});
 const T=(id,name,group,td)=>({id,name,group,source:'twelve',td});
 const MARKETS=[
  T('XAUUSD','Gold · XAU/USD','Metals & energy','XAU/USD'),T('XAGUSD','Silver · XAG/USD','Metals & energy','XAG/USD'),T('WTIUSD','Crude oil · WTI','Metals & energy','WTI/USD'),
  T('EURUSD','EUR/USD','Forex','EUR/USD'),T('GBPUSD','GBP/USD','Forex','GBP/USD'),T('USDJPY','USD/JPY','Forex','USD/JPY'),T('USDCAD','USD/CAD','Forex','USD/CAD'),T('AUDUSD','AUD/USD','Forex','AUD/USD'),T('USDCHF','USD/CHF','Forex','USD/CHF'),T('NZDUSD','NZD/USD','Forex','NZD/USD'),T('EURJPY','EUR/JPY','Forex','EUR/JPY'),T('GBPJPY','GBP/JPY','Forex','GBP/JPY'),
  T('SPY','S&P 500 · SPY','Indices (ETFs)','SPY'),T('QQQ','Nasdaq 100 · QQQ','Indices (ETFs)','QQQ'),T('DIA','Dow Jones · DIA','Indices (ETFs)','DIA'),
  T('AAPL','Apple','Stocks','AAPL'),T('MSFT','Microsoft','Stocks','MSFT'),T('NVDA','NVIDIA','Stocks','NVDA'),T('TSLA','Tesla','Stocks','TSLA'),T('AMZN','Amazon','Stocks','AMZN'),T('META','Meta','Stocks','META'),T('GOOGL','Alphabet','Stocks','GOOGL'),
  C('BTCUSD','Bitcoin · BTC/USD','BTC/USD','XBTUSD'),C('ETHUSD','Ethereum · ETH/USD','ETH/USD','ETHUSD'),C('SOLUSD','Solana · SOL/USD','SOL/USD','SOLUSD'),C('XRPUSD','XRP · XRP/USD','XRP/USD','XRPUSD'),C('DOGEUSD','Dogecoin · DOGE/USD','DOGE/USD','XDGUSD'),C('ADAUSD','Cardano · ADA/USD','ADA/USD','ADAUSD'),C('LTCUSD','Litecoin · LTC/USD','LTC/USD','LTCUSD'),C('LINKUSD','Chainlink · LINK/USD','LINK/USD','LINKUSD'),C('AVAXUSD','Avalanche · AVAX/USD','AVAX/USD','AVAXUSD')
 ];
 const byId=id=>MARKETS.find(m=>m.id===id);
 const TD_INTERVAL={1:'1min',5:'5min',15:'15min',30:'30min',60:'1h'};
 const KEY='mm-twelvedata-key';
 const getKey=()=>{try{return localStorage.getItem(KEY)||'';}catch{return '';}};
 const setKey=v=>{try{v?localStorage.setItem(KEY,v.trim()):localStorage.removeItem(KEY);}catch{}};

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

  async function twelve(){
   const key=getKey();if(!key)throw Object.assign(Error('Add your Twelve Data API key to stream '+market.name+'.'),{code:'key'});
   const base='https://api.twelvedata.com/',q=s=>s+(s.includes('?')?'&':'?')+'apikey='+encodeURIComponent(key);
   async function history(){
    const j=await getJSON(q(base+'time_series?symbol='+encodeURIComponent(market.td)+'&interval='+TD_INTERVAL[minutes]+'&outputsize=1500&timezone=UTC&order=asc'));
    if(j.status==='error')throw Object.assign(Error('Twelve Data: '+j.message),{code:j.code});
    const fresh=(j.values||[]).map(v=>({timestamp:Date.parse(v.datetime.replace(' ','T')+'Z'),open:+v.open,high:+v.high,low:+v.low,close:+v.close,volume:+(v.volume||0)})).filter(r=>Number.isFinite(r.timestamp)&&r.close>0);
    if(fresh.length<80)throw Error('Twelve Data returned only '+fresh.length+' candles for '+market.name+'.');
    // Keep any locally built candles newer than the provider's last candle.
    const lastFresh=fresh.at(-1).timestamp;rows=[...fresh,...rows.filter(r=>r.timestamp>lastFresh)];
   }
   status('Loading history…','wait');await history();emit(true);
   later(function resync(){history().then(()=>emit(true)).catch(()=>{});later(resync,15*60000);},15*60000);
   const tick=(price,time)=>{const r=applyTick(rows,price,time,minutes);emit(r.closed);};
   let pollMs=8000;
   const poll=async()=>{
    try{const j=await getJSON(q(base+'price?symbol='+encodeURIComponent(market.td)));
     if(j.status==='error'){if(j.code===429){pollMs=60000;status('Rate limit reached · retrying in 60 s','wait');}else throw Error('Twelve Data: '+j.message);}
     else{pollMs=8000;tick(+j.price,Date.now());status('LIVE · Twelve Data · updates every 8 s','poll');}
    }catch(e){status('Price check failed · retrying','wait');}
    later(poll,pollMs);
   };
   // Try the real-time stream first; fall back to polling if the plan has no access.
   let streamed=false;
   try{
    socket=new WebSocket('wss://ws.twelvedata.com/v1/quotes/price?apikey='+encodeURIComponent(key));
    const beat=setInterval(()=>{if(socket?.readyState===1)socket.send(JSON.stringify({action:'heartbeat'}));},10000);timers.push(beat);
    socket.onopen=()=>socket.send(JSON.stringify({action:'subscribe',params:{symbols:market.td}}));
    socket.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
     if(m.event==='subscribe-status'){if(m.status==='ok'&&(m.success||[]).length){streamed=true;status('LIVE · Twelve Data stream');}else{socket.close();}}
     if(m.event==='price'&&m.symbol===market.td){streamed=true;tick(+m.price,(m.timestamp||Date.now()/1000)*1000);status('LIVE · Twelve Data stream');}};
    socket.onclose=()=>{if(!stopped&&!streamed)poll();else if(!stopped){streamed=false;status('Stream closed · switching to updates every 8 s','wait');poll();}};
    later(()=>{if(!streamed){socket?.close();}},6000);
   }catch{poll();}
  }

  (market.source==='kraken'?kraken():twelve()).catch(fail);
  return {stop(){stopped=true;timers.forEach(t=>{clearTimeout(t);clearInterval(t);});if(socket){socket.onclose=null;try{socket.close();}catch{}}}};
 }

 const api={MARKETS,byId,connect,applyTick,mergeCandle,getKey,setKey};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window!=='undefined')window.MMLiveFeed=api;
})();
