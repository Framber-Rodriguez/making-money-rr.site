/* Making Money · live market feed
 * Crypto: Kraken public REST history + WebSocket candles (tick by tick, no key).
 * Gold, forex, indices, stocks, oil…: your own broker's prices from MT5, sent by
 * the MakingMoneyBridge Expert Advisor to your Supabase database (free) and
 * read here every second with a private bridge key stored in this browser.
 */
(() => {
 const C=(id,name,ws,rest)=>({id,name,group:'Crypto · Kraken',source:'kraken',ws,rest});
 const CRYPTO=[C('BTCUSD','Bitcoin · BTC/USD','BTC/USD','XBTUSD'),C('ETHUSD','Ethereum · ETH/USD','ETH/USD','ETHUSD'),C('SOLUSD','Solana · SOL/USD','SOL/USD','SOLUSD'),C('XRPUSD','XRP · XRP/USD','XRP/USD','XRPUSD'),C('DOGEUSD','Dogecoin · DOGE/USD','DOGE/USD','XDGUSD'),C('ADAUSD','Cardano · ADA/USD','ADA/USD','ADAUSD'),C('LTCUSD','Litecoin · LTC/USD','LTC/USD','LTCUSD'),C('LINKUSD','Chainlink · LINK/USD','LINK/USD','LINKUSD'),C('AVAXUSD','Avalanche · AVAX/USD','AVAX/USD','AVAXUSD')];
 const MT5_GROUP='Your broker · MT5';
 const mt5Market=symbol=>({id:'MT5:'+symbol,name:symbol,group:MT5_GROUP,source:'mt5',symbol});
 let mt5Symbols=['XAUUSD'];
 const markets=()=>[...mt5Symbols.map(mt5Market),...CRYPTO];
 const byId=id=>typeof id==='string'&&id.startsWith('MT5:')&&/^[A-Za-z0-9._#&+!-]{1,32}$/.test(id.slice(4))?mt5Market(id.slice(4)):CRYPTO.find(m=>m.id===id);
 function setMt5Symbols(list){const clean=[...new Set(list.filter(s=>/^[A-Za-z0-9._#&+!-]{1,32}$/.test(s)))];if(clean.length)mt5Symbols=clean;}

 /* Private bridge key (random, generated once per browser) + Supabase address. */
 const KEY='mm-mt5-bridge-key';
 function getKey(){try{let k=localStorage.getItem(KEY);if(!k){const b=new Uint8Array(24);crypto.getRandomValues(b);k=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');localStorage.setItem(KEY,k);}return k;}catch{return '';}}
 function setKey(v){try{v?localStorage.setItem(KEY,v.trim()):localStorage.removeItem(KEY);}catch{}}
 const server=()=>window.MMSupabase||null;
 function connectionCode(){const s=server(),k=getKey();return s&&k?s.url+'|'+s.key+'|'+k:'';}
 async function rpc(fn,body){
  const s=server();if(!s)throw Error('Server connection is still loading. Try again in a moment.');
  const headers={'Content-Type':'application/json',apikey:s.key};if(s.key.startsWith('eyJ'))headers.Authorization='Bearer '+s.key;
  const r=await fetch(s.url+'/rest/v1/rpc/'+fn,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  const j=await r.json().catch(()=>null);
  if(!r.ok){const m=j?.message||('Server answered '+r.status);throw Error(/could not find the function|does not exist/i.test(m)?'MT5 bridge is not set up on the server yet (run the setup SQL in Supabase).':m);}
  return j;
 }
 async function listMt5(){const rows=await rpc('mm_mt5_list',{p_key:getKey()});return rows||[];}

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

  async function mt5(){
   const key=getKey(),sym=market.symbol;
   async function history(){
    const bars=await rpc('mm_mt5_history',{p_key:key,p_symbol:sym,p_tf:minutes,p_limit:1500});
    const fresh=(bars||[]).map(b=>({timestamp:+b.t,open:+b.o,high:+b.h,low:+b.l,close:+b.c,volume:+b.v})).filter(r=>Number.isFinite(r.timestamp)&&r.close>0);
    if(!fresh.length)throw Object.assign(Error('No MT5 prices for '+sym+' yet. Open MT5 with the Making Money Bridge running and '+sym+' in Market Watch.'),{code:'bridge'});
    const lastFresh=fresh.at(-1).timestamp;rows=[...fresh,...rows.filter(r=>r.timestamp>lastFresh)];
   }
   status('Loading history…','wait');await history();emit(true);
   later(function resync(){history().then(()=>emit(true)).catch(()=>{});later(resync,5*60000);},5*60000);
   let lastTickMs=0;
   const poll=async()=>{
    try{
     const t=(await rpc('mm_mt5_tick',{p_key:key,p_symbol:sym}))?.[0];
     if(!t)status('MT5 is not sending '+sym,'error');
     else if(t.age_s>20)status('MT5 offline · last price '+Math.round(t.age_s)+' s ago','wait');
     else{if(t.tick_ms!==lastTickMs){lastTickMs=t.tick_ms;const r=applyTick(rows,+t.bid,+t.tick_ms,minutes);emit(r.closed);}status('LIVE · MT5 · your broker');}
    }catch(e){status('Connection problem · retrying','wait');}
    later(poll,1000);
   };
   poll();
  }

  (market.source==='kraken'?kraken():mt5()).catch(fail);
  return {stop(){stopped=true;timers.forEach(t=>{clearTimeout(t);clearInterval(t);});if(socket){socket.onclose=null;try{socket.close();}catch{}}}};
 }

 const api={get MARKETS(){return markets();},byId,connect,applyTick,mergeCandle,getKey,setKey,setMt5Symbols,connectionCode,listMt5};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window!=='undefined')window.MMLiveFeed=api;
})();
