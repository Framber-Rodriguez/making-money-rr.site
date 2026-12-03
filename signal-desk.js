/* Making Money · Signal Desk
 * Turns closed candles into one clear trade call:
 *  - market structure scanner (trend, swing highs/lows, LH/LL, state, streak)
 *  - buy and sell probabilities measured on historical look-alike setups
 *  - a quality grade for each side (simulated stop/target outcomes, in R)
 *  - an entry plan (entry, stop, targets) or the exact trigger to wait for
 *  - a projected price path with a 25–75% band, drawn on the chart
 * Everything uses only prices known at each candle's close. Percentages are
 * historical frequencies on this market's loaded history, not guarantees.
 */
(() => {
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
 const quantile=(a,q)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),p=(s.length-1)*q,lo=Math.floor(p),hi=Math.ceil(p);return s[lo]+(s[hi]-s[lo])*(p-lo);};

 function ema(values,period){const k=2/(period+1),out=[];let prev=values[0];for(let i=0;i<values.length;i++){prev=i?values[i]*k+prev*(1-k):values[0];out.push(prev);}return out;}
 function atrSeries(data,period=14){const tr=data.map((r,i)=>i?Math.max(r.high-r.low,Math.abs(r.high-data[i-1].close),Math.abs(r.low-data[i-1].close)):r.high-r.low);const out=[];let a=tr[0];for(let i=0;i<tr.length;i++){a=i<period?(a*i+tr[i])/(i+1):(a*(period-1)+tr[i])/period;out.push(a||1e-9);}return out;}
 function rsiSeries(closes,period=14){const out=[50];let g=0,l=0;for(let i=1;i<closes.length;i++){const d=closes[i]-closes[i-1],up=Math.max(d,0),dn=Math.max(-d,0);if(i<=period){g=(g*(i-1)+up)/i;l=(l*(i-1)+dn)/i;}else{g=(g*(period-1)+up)/period;l=(l*(period-1)+dn)/period;}out.push(l===0?(g===0?50:100):100-100/(1+g/l));}return out;}

 /* Swing structure. A pivot needs `w` candles on each side, so it is only
  * known w candles later (no look-ahead). */
 function structure(data,w=2){
  const highs=[],lows=[],out=[];let brokenHigh=-1,brokenLow=-1,streak=0,lastTrend='Range';
  for(let i=0;i<data.length;i++){
   const j=i-w;let added=null;
   if(j>=w){
    let isH=true,isL=true;for(let k=j-w;k<=j+w;k++){if(k===j)continue;const right=k>j;if(right?data[k].high>data[j].high:data[k].high>=data[j].high)isH=false;if(right?data[k].low<data[j].low:data[k].low<=data[j].low)isL=false;}
    if(isH){highs.push({price:data[j].high,index:j,time:data[j].timestamp});added='high';}
    if(isL){lows.push({price:data[j].low,index:j,time:data[j].timestamp});added=added?'both':'low';}
   }
   const h1=highs.at(-1),h0=highs.at(-2),l1=lows.at(-1),l0=lows.at(-2);
   const trend=h1&&h0&&l1&&l0?(h1.price<h0.price&&l1.price<l0.price?'Bearish':h1.price>h0.price&&l1.price>l0.price?'Bullish':'Range'):'Range';
   if(added){
    const cont=trend==='Bearish'?((added!=='low'&&h1&&h0&&h1.price<h0.price)||(added!=='high'&&l1&&l0&&l1.price<l0.price)):trend==='Bullish'?((added!=='low'&&h1&&h0&&h1.price>h0.price)||(added!=='high'&&l1&&l0&&l1.price>l0.price)):false;
    streak=trend!==lastTrend?(trend==='Range'?0:1):cont?streak+1:streak;
   }else if(trend!==lastTrend)streak=trend==='Range'?0:1;
   lastTrend=trend;
   let bos=null,level=null;
   if(i&&h1&&h1.index!==brokenHigh&&data[i-1].close<=h1.price&&data[i].close>h1.price){bos='up';level=h1.price;brokenHigh=h1.index;}
   if(i&&l1&&l1.index!==brokenLow&&data[i-1].close>=l1.price&&data[i].close<l1.price){bos='down';level=l1.price;brokenLow=l1.index;}
   out.push({trend,high:h1?.price,low:l1?.price,highs:highs.length,lows:lows.length,streak,bos,level,lastPivot:added||out.at(-1)?.lastPivot||null});
  }
  return {states:out,highs,lows};
 }

 const rate=(yes,n,min=12)=>n>=min?{p:(yes+1)/(n+2),n}:{p:null,n};
 const level=p=>p===null?'—':p>=.65?'HIGH':p>=.45?'MEDIUM':'LOW';

 /* Simulate a stop/target trade over the next H candles. Returns R multiple. */
 function simulate(data,i,side,atr,H,stopR=1,targetR=1.5){
  const e=data[i].close,sl=side==='buy'?e-stopR*atr:e+stopR*atr,tp=side==='buy'?e+targetR*atr:e-targetR*atr;
  for(let k=1;k<=H&&i+k<data.length;k++){const r=data[i+k];
   if(side==='buy'){if(r.low<=sl)return -1;if(r.high>=tp)return targetR;}
   else{if(r.high>=sl)return -1;if(r.low<=tp)return targetR;}
  }
  const last=data[Math.min(i+H,data.length-1)].close;return clamp((side==='buy'?last-e:e-last)/(stopR*atr),-1,targetR);
 }

 function grade(expR,p){const s=clamp(Math.round(50+expR*80+(p-.5)*60),0,100);return s>=72?{score:s,letter:'A',label:'Strong',fires:3}:s>=60?{score:s,letter:'B',label:'Good',fires:2}:s>=48?{score:s,letter:'C',label:'Weak',fires:1}:{score:s,letter:'D',label:'Avoid',fires:0};}


 /* ---------- One strategy at a time ----------
  * 1. Read the market state (regime) at the last closed candle.
  * 2. Pick the ONE strategy built for that state:
  *      trend → Pullback · tight squeeze → Breakout · sideways box → Range.
  *    Counter-trend is known but switched off (lowest win rate, not for beginners).
  * 3. Replay that exact rule on this market's history (fixed rules, nothing fitted)
  *    and only allow a BUY/SELL when its measured record passes a strict filter.
  * Every trade uses the same plan that is shown: stop 1 ATR, target 1.5 ATR. */
 const STRATEGIES={
  pullback:{name:'Pullback',regime:'Trend',how:'Trade with the trend: buy a dip to the 21 EMA in an uptrend, sell a bounce to it in a downtrend.'},
  breakout:{name:'Breakout',regime:'Squeeze',how:'After a quiet, tight market, enter when a strong candle closes outside the 20-candle box.'},
  range:{name:'Range',regime:'Sideways',how:'In a sideways box, buy a rejection at the bottom and sell a rejection at the top.'},
  counter:{name:'Counter-trend',regime:'Exhaustion',how:'Fade an overstretched move. Switched off: lowest win rate, not suitable for beginners.',off:true}
 };
 const STOP_ATR=1,TARGET_ATR=1.5,MIN_TRADES=12,LIVE_MIN=20,WINDOW=700;
 function strategyEngine(data,ind,H,opts={}){
  const {e21,e50,atr,rsi,S}=ind,n=data.length,minWin=opts.minWin??.6,minExp=opts.minExp??.15,hold=2*H;
  const bw=new Array(n).fill(null);
  for(let i=19;i<n;i++){let m=0,v=0;for(let k=i-19;k<=i;k++)m+=data[k].close;m/=20;for(let k=i-19;k<=i;k++)v+=(data[k].close-m)**2;bw[i]=4*Math.sqrt(v/20)/(m||1);}
  const boxHi=i=>{let h=-Infinity;for(let k=i-20;k<i;k++)h=Math.max(h,data[k].high);return h;},boxLo=i=>{let l=Infinity;for(let k=i-20;k<i;k++)l=Math.min(l,data[k].low);return l;};
  function regime(i){
   if(i<130)return null;const s=S[i];
   if(s.trend==='Bullish'&&e21[i]>e50[i]&&e50[i]>e50[i-10])return {id:'pullback',dir:1};
   if(s.trend==='Bearish'&&e21[i]<e50[i]&&e50[i]<e50[i-10])return {id:'pullback',dir:-1};
   let below=0;for(let k=i-120;k<i;k++)if(bw[k]!==null&&bw[k]<bw[i])below++;
   if(below/120<=.2)return {id:'breakout',dir:0};
   if(s.high!==undefined&&s.low!==undefined&&s.high-s.low>=2.5*atr[i]&&data[i].close<s.high&&data[i].close>s.low&&Math.abs(e21[i]-e50[i])<.6*atr[i])return {id:'range',dir:0};
   return null;
  }
  const reg=data.map((_,i)=>regime(i));
  // Does strategy `id` fire at candle i? Returns 'buy' | 'sell' | null.
  function fires(id,i){
   const r=data[i],a=atr[i],g=reg[i],bull=r.close>r.open,bear=r.close<r.open;
   if(id==='pullback'){if(!g||g.id!=='pullback')return null;
    if(g.dir>0&&r.low<=e21[i]+.3*a&&r.close>e21[i]&&bull&&rsi[i]>=38&&rsi[i]<=70)return 'buy';
    if(g.dir<0&&r.high>=e21[i]-.3*a&&r.close<e21[i]&&bear&&rsi[i]<=62&&rsi[i]>=30)return 'sell';return null;}
   if(id==='breakout'){const p=reg[i-1];if(!p||p.id!=='breakout')return null;
    if(r.close>boxHi(i)&&r.close-r.open>=.4*a)return 'buy';if(r.close<boxLo(i)&&r.open-r.close>=.4*a)return 'sell';return null;}
   if(id==='range'){if(!g||g.id!=='range')return null;const s=S[i],w=s.high-s.low;
    if(r.low<=s.low+.25*w&&bull&&rsi[i]<45)return 'buy';if(r.high>=s.high-.25*w&&bear&&rsi[i]>55)return 'sell';return null;}
   return null;
  }
  function record(id){
   const trades=[];let last=-Infinity;
   for(let i=130;i+hold<n;i++){const side=fires(id,i);if(!side||i-last<H)continue;last=i;trades.push({time:data[i].timestamp,side,r:simulate(data,i,side,atr[i],hold,STOP_ATR,TARGET_ATR)});}
   const wins=trades.filter(t=>t.r>0).length,t=trades.length,exp=t?trades.reduce((s,x)=>s+x.r,0)/t:0;
   return {trades:t,wins,losses:t-wins,winRate:t?wins/t:null,expectancy:exp,recent:trades.slice(-10)};
  }
  const now=n-1,g=reg[now],records={};
  for(const id of ['pullback','breakout','range'])records[id]=record(id);
  const id=g?.id||null,rec=id?records[id]:null,side=id?fires(id,now):null;
  const proven=!!rec&&rec.trades>=MIN_TRADES&&rec.winRate>=minWin&&rec.expectancy>=minExp;
  let action='WAIT',reason;
  if(!id)reason='Market state is unclear (no clean trend, squeeze or range). No strategy applies, so no trade.';
  else if(!rec.trades||rec.trades<MIN_TRADES)reason=STRATEGIES[id].name+' has only '+rec.trades+' past signals on this chart. Not enough proof yet, so no trade.';
  else if(!proven)reason=STRATEGIES[id].name+' won '+Math.round(rec.winRate*100)+'% here (avg '+(rec.expectancy>=0?'+':'')+rec.expectancy.toFixed(2)+' R). Below the safety filter, so no trade.';
  else if(!side)reason=STRATEGIES[id].name+' is proven here. Waiting for its entry candle.';
  else{action=side==='buy'?'BUY':'SELL';reason=STRATEGIES[id].name+' entry: won '+rec.wins+' of its last '+rec.trades+' signals on this chart.';}
  // Learning from its own live mistakes: the journal keeps grading every real
  // signal. If the recent LIVE results of this strategy lose money, it is paused
  // (still tracked, so it restarts by itself once its live record recovers).
  const rawAction=action,live=id&&opts.live?opts.live[id]:null;
  const paused=!!live&&live.trades>=LIVE_MIN&&(live.expectancy<=0||live.winRate<.45);
  if(paused&&action!=='WAIT'){action='WAIT';}
  if(paused)reason=STRATEGIES[id].name+' is paused: its last '+live.trades+' live signals won '+Math.round(live.winRate*100)+'% (avg '+(live.expectancy>=0?'+':'')+live.expectancy.toFixed(2)+' R). It stays tracked and restarts when live results recover.';
  const a=atr[now],price=data[now].close,s=S[now];let waitFor='';
  if(action==='WAIT'&&id&&proven&&!paused){
   if(id==='pullback')waitFor=g.dir>0?'Buy when price dips to about '+e21[now].toFixed(dp(price))+' (21 EMA) and a green candle closes above it.':'Sell when price bounces to about '+e21[now].toFixed(dp(price))+' (21 EMA) and a red candle closes below it.';
   if(id==='breakout')waitFor='Buy on a strong close above '+boxHi(n).toFixed(dp(price))+' or sell on a strong close below '+boxLo(n).toFixed(dp(price))+'.';
   if(id==='range')waitFor='Buy a green rejection near '+s.low.toFixed(dp(price))+' or sell a red rejection near '+s.high.toFixed(dp(price))+'.';
  }
  /* Projection that follows the active strategy and stays put:
   *  - a running trade: path from its entry, in its direction, from that strategy's past signals
   *  - no trade: path from the start of the current block of H candles in this market state
   *    (pullback: with the trend; range: back toward the middle; breakout: either way until it breaks)
   * It is only re-drawn when a new block starts, the strategy changes or a trade opens. */
  let trade=null;
  if(id)for(let i=now;i>=Math.max(130,now-hold+1);i--){const sd=fires(id,i);if(!sd)continue;
   const e=data[i].close,ai=atr[i],sl=sd==='buy'?e-STOP_ATR*ai:e+STOP_ATR*ai,tp=sd==='buy'?e+TARGET_ATR*ai:e-TARGET_ATR*ai;let done=false;
   for(let k=i+1;k<=now;k++){const c=data[k];if(sd==='buy'?(c.low<=sl||c.high>=tp):(c.high>=sl||c.low<=tp)){done=true;break;}}
   if(!done&&proven&&!paused)trade={time:data[i].timestamp,side:sd,entry:e,stop:sl,target:tp,candles:now-i};break;}
  let projection=null;
  if(id){
   const L=2*H,same=(x,y)=>!!x&&!!y&&x.id===y.id&&x.dir===y.dir;let rs=now;while(rs>130&&same(reg[rs-1],g))rs--;
   const anchor=trade?now-trade.candles:now-((now-rs)%H),mid=i=>(S[i].high+S[i].low)/2;
   const sgnAt=i=>trade?(trade.side==='buy'?1:-1):id==='pullback'?g.dir:id==='range'?(mid(i)>=data[i].close?1:-1):1;
   let idx=[];
   if(trade){for(let i=130;i+L<=anchor;i++)if(fires(id,i)===trade.side)idx.push(i);}
   if(idx.length<5){idx=[];for(let i=Math.max(130,anchor-1500);i+L<=anchor;i++)if(same(reg[i],reg[anchor]))idx.push(i);}
   idx=idx.slice(-300);
   if(idx.length>=5){const sNow=sgnAt(anchor),p0=data[anchor].close,a0=atr[anchor],pts=[{time:data[anchor].timestamp,mid:p0,low:p0,high:p0}];
    for(let k=1;k<=L;k++){const v=idx.map(i=>sgnAt(i)*(data[i+k].close-data[i].close)/atr[i]);
     const q1=p0+sNow*quantile(v,.25)*a0,q3=p0+sNow*quantile(v,.75)*a0;pts.push({time:data[anchor].timestamp+k*(data[now].timestamp-data[now-1].timestamp),mid:p0+sNow*median(v)*a0,low:Math.min(q1,q3),high:Math.max(q1,q3)});}
    for(let k=2;k<pts.length-1;k++)pts[k].mid=(pts[k-1].mid+pts[k].mid*2+pts[k+1].mid)/4;
    projection={points:pts,anchor:data[anchor].timestamp,samples:idx.length,kind:trade?'trade':'state',
     note:trade?'Path of past '+STRATEGIES[id].name+' '+trade.side+' signals, drawn from this trade\'s entry.':id==='pullback'?'Typical path while the trend continues, redrawn every '+H+' candles.':id==='range'?'Typical move back toward the middle of the range, redrawn every '+H+' candles.':'Squeeze: price can break either way. The band shows the usual size of the move.'};}
  }
  return {id,trade,projection,name:id?STRATEGIES[id].name:'None',regime:id?STRATEGIES[id].regime+(g.dir>0?' up':g.dir<0?' down':''):'Unclear',how:id?STRATEGIES[id].how:'',
   record:rec,records,proven:proven&&!paused,paused,live,rawAction,action,side:side||(g?.dir>0?'buy':g?.dir<0?'sell':null),reason,waitFor,minWin,
   stop:action==='BUY'?price-STOP_ATR*a:action==='SELL'?price+STOP_ATR*a:null,target:action==='BUY'?price+TARGET_ATR*a:action==='SELL'?price-TARGET_ATR*a:null};
 }

 function analyze(input,opts={}){
  const data=(input||[]).filter(r=>[r.open,r.high,r.low,r.close,r.timestamp].every(Number.isFinite)).slice(-6000);
  if(data.length<80)return {ready:false,reason:'Need at least 80 closed candles to scan. '+data.length+' loaded.'};
  const n=data.length,closes=data.map(r=>r.close),diffs=data.slice(1).map((r,i)=>r.timestamp-data[i].timestamp).filter(x=>x>0),step=median(diffs)||60000;
  const H=clamp(Math.round((opts.minutes||30)*60000/step),3,30);
  const e9=ema(closes,9),e21=ema(closes,21),e50=ema(closes,50),atr=atrSeries(data),rsi=rsiSeries(closes),st=structure(data),S=st.states;
  const tnum=t=>t==='Bullish'?1:t==='Bearish'?-1:0;
  const score=i=>{const a=atr[i];return clamp(.32*tnum(S[i].trend)+.24*clamp((e9[i]-e21[i])/a,-1,1)+.16*clamp((e21[i]-e50[i])/(2*a),-1,1)+.14*clamp(i>=5?(closes[i]-closes[i-5])/(2*a):0,-1,1)+.14*clamp((rsi[i]-50)/25,-1,1),-1,1);};
  const now=n-1,sNow=score(now),cur=S[now],a=atr[now],price=closes[now];

  // Historical look-alikes: same structure trend first, then closest score.
  const pool=[];for(let i=60;i+H<n;i++)pool.push({i,d:Math.abs(score(i)-sNow)+(S[i].trend===cur.trend?0:.35)});
  pool.sort((x,y)=>x.d-y.d);
  const K=clamp(Math.round(pool.length*.2),30,250),analogs=pool.slice(0,K);
  let ups=0,buyR=[],sellR=[];
  for(const {i} of analogs){if(closes[i+H]>closes[i])ups++;buyR.push(simulate(data,i,'buy',atr[i],H));sellR.push(simulate(data,i,'sell',atr[i],H));}
  const m=analogs.length,buyP=m?(ups+1)/(m+2):.5,sellP=1-buyP,avg=x=>x.reduce((s,v)=>s+v,0)/(x.length||1);
  const buyExp=avg(buyR),sellExp=avg(sellR),buyWin=buyR.filter(x=>x>0).length/(buyR.length||1),sellWin=sellR.filter(x=>x>0).length/(sellR.length||1);
  const buy={side:'buy',probability:buyP,winRate:buyWin,expectancy:buyExp,...grade(buyExp,buyP)},sell={side:'sell',probability:sellP,winRate:sellWin,expectancy:sellExp,...grade(sellExp,sellP)};


  // Scanner statistics.
  let cN=0,cY=0,bu=0,buY=0,bd=0,bdY=0,ru=0,ruY=0,rd=0,rdY=0;
  for(let i=60;i+H<n;i++){const s=S[i],fut=data.slice(i+1,i+H+1);
   if(s.trend===cur.trend&&s.trend!=='Range'&&i%H===0){cN++;const d=closes[i+H]-closes[i];if(s.trend==='Bullish'?d>0:d<0)cY++;}
   if(s.bos==='up'){bu++;if(fut.some(r=>r.low<=s.level))buY++;}
   if(s.bos==='down'){bd++;if(fut.some(r=>r.high>=s.level))bdY++;}
   if(i%H===0&&s.high>closes[i]){ru++;if(fut.some(r=>r.high>=s.high))ruY++;}
   if(i%H===0&&s.low<closes[i]){rd++;if(fut.some(r=>r.low<=s.low))rdY++;}
  }
  const scanner={trend:cur.trend,highs:cur.highs,lows:cur.lows,high:cur.high,low:cur.low,streak:cur.streak,
   highLabel:cur.trend==='Bearish'?'LH':cur.trend==='Bullish'?'HH':'Swing high',lowLabel:cur.trend==='Bearish'?'LL':cur.trend==='Bullish'?'HL':'Swing low',
   continuation:rate(cY,cN),retestBosUp:rate(buY,bu),retestUp:rate(ruY,ru),retestBosDown:rate(bdY,bd),retestDown:rate(rdY,rd)};
  scanner.state=cur.high!==undefined&&price>cur.high?'Breaking above '+scanner.highLabel:cur.low!==undefined&&price<cur.low?'Breaking below '+scanner.lowLabel:cur.lastPivot==='low'?'Validating high…':cur.lastPivot==='high'?'Validating low…':'Waiting for swings';

  // The call.
  const best=buy.expectancy>=sell.expectancy?buy:sell,isBuy=best===buy,aligned=isBuy?cur.trend!=='Bearish':cur.trend!=='Bullish';
  const enter=best.letter<='B'&&best.probability>=.55&&best.expectancy>0&&aligned&&m>=30;
  const swingStop=isBuy?cur.low:cur.high,structStop=swingStop!==undefined&&Math.abs(price-swingStop)<=2.2*a&&Math.abs(price-swingStop)>=.5*a;
  const stop=structStop?(isBuy?swingStop-.1*a:swingStop+.1*a):(isBuy?price-a:price+a),risk=Math.abs(price-stop);
  const nextLevel=isBuy?cur.high:cur.low,tp1=isBuy?price+1.5*risk:price-1.5*risk;
  let tp2=isBuy?price+3*risk:price-3*risk;if(nextLevel!==undefined&&(isBuy?nextLevel>tp1:nextLevel<tp1))tp2=isBuy?Math.min(tp2,nextLevel):Math.max(tp2,nextLevel);
  const plan={action:enter?(isBuy?'BUY':'SELL'):'WAIT',side:best.side,entry:price,zone:isBuy?[Math.min(price,Math.max(e21[now],price-.5*a)),price]:[price,Math.max(price,Math.min(e21[now],price+.5*a))],stop,tp1,tp2,rr:Math.abs(tp1-price)/(risk||1),
   triggerBuy:cur.high,triggerSell:cur.low,why:[]};
  const pct=x=>Math.round(x*100)+'%';
  if(enter)plan.why.push(best.side.toUpperCase()+' wins '+pct(best.winRate)+' of '+m+' similar setups (stop 1 ATR · target 1.5 ATR).',cur.trend+' structure, streak '+cur.streak+'.','Momentum score '+(sNow>=0?'+':'')+sNow.toFixed(2)+' · RSI '+rsi[now].toFixed(0)+'.');
  else{
   if(m<30)plan.why.push('Not enough history yet for a reliable call.');
   else if(!aligned)plan.why.push('The stronger side ('+best.side+') fights the '+cur.trend.toLowerCase()+' structure.');
   else plan.why.push('No side has a clear edge: buy '+pct(buy.probability)+' vs sell '+pct(sell.probability)+', best grade '+best.letter+'.');
   if(cur.high!==undefined)plan.why.push('BUY trigger: a candle closes above '+cur.high.toFixed(dp(price))+' ('+scanner.highLabel+').');
   if(cur.low!==undefined)plan.why.push('SELL trigger: a candle closes below '+cur.low.toFixed(dp(price))+' ('+scanner.lowLabel+').');
  }
  // The single-strategy engine has the final word on BUY/SELL/WAIT, and draws the projection.
  const strategy=strategyEngine(data,{e21,e50,atr,rsi,S},H,opts),projection=strategy.projection?.points||[];
  plan.action=strategy.action;plan.why=[strategy.reason];if(strategy.waitFor)plan.why.push(strategy.waitFor);
  if(strategy.action!=='WAIT'){const isB=strategy.action==='BUY';plan.side=isB?'buy':'sell';plan.stop=strategy.stop;plan.tp1=strategy.target;plan.tp2=isB?price+3*a:price-3*a;plan.rr=TARGET_ATR/STOP_ATR;plan.zone=isB?[price-.25*a,price]:[price,price+.25*a];}
  else if(strategy.side){plan.side=strategy.side;}
  return {ready:true,strategy,asOf:data[now].timestamp,step,horizon:H,minutes:Math.round(H*step/60000),price,atr:a,score:sNow,rsi:rsi[now],samples:m,buy,sell,plan,scanner,projection,
   overall:{fires:strategy.action!=='WAIT'?3:strategy.proven?1:0},candles:data};
 }
 function dp(p){return p>=1000?2:p>=10?3:p>=1?4:6;}

 const api={WINDOW,analyze,strategyEngine,STRATEGIES,structure,ema,atrSeries,rsiSeries,simulate,dp,level};
 if(typeof module!=='undefined')module.exports=api;
 if(typeof window==='undefined'||typeof document==='undefined')return;
 window.MMSignalDesk=api;

 /* ---------- UI ---------- */
 const $=id=>document.getElementById(id);
 let chart,candles,mid,bandHi,bandLo,lines=[],identity='',lastResult=null,lastSymbol='';
 const fmt=(v,p)=>v===undefined||v===null||!Number.isFinite(v)?'—':v.toFixed(dp(p??v));
 const pctTxt=p=>p===null?'—':Math.round(p*100)+'%';
 const fires=n=>n?'🔥'.repeat(n):'—';
 function set(id,v){const el=$(id);if(el)el.textContent=v;}
 function tone(id,cls){const el=$(id);if(el){el.classList.remove('up','down','neutral','hi','mid','lo');if(cls)el.classList.add(cls);}}
 function rateCell(id,r){set(id,r.p===null?'Few samples':pctTxt(r.p)+' · '+level(r.p));tone(id,r.p===null?null:r.p>=.65?'hi':r.p>=.45?'mid':'lo');}

 function ensureChart(){
  if(chart||!window.LightweightCharts||!$('sdChart'))return !!chart;
  const L=window.LightweightCharts;
  chart=L.createChart($('sdChart'),{autoSize:true,layout:{background:{color:'transparent'},textColor:'#9fb5a8',fontFamily:'Inter,system-ui,sans-serif',attributionLogo:true},grid:{vertLines:{color:'#14221a'},horzLines:{color:'#14221a'}},rightPriceScale:{borderColor:'#22362a'},timeScale:{borderColor:'#22362a',timeVisible:true,rightOffset:4},crosshair:{mode:0}});
  candles=chart.addSeries(L.CandlestickSeries,{upColor:'#22e584',downColor:'#ff5d73',borderVisible:false,wickUpColor:'#22e584',wickDownColor:'#ff5d73'});
  bandHi=chart.addSeries(L.LineSeries,{color:'#7aa7ff66',lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
  bandLo=chart.addSeries(L.LineSeries,{color:'#7aa7ff66',lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
  mid=chart.addSeries(L.LineSeries,{color:'#7aa7ff',lineWidth:3,lineStyle:1,priceLineVisible:false,lastValueVisible:true,title:'Projected'});
  return true;
 }

 function render(r,symbol){
  lastResult=r;const desk=$('signalDesk');if(!desk)return;
  desk.classList.toggle('hasData',!!r.ready);
  if(!r.ready){set('sdEmptyText',r.reason);return;}
  const P=r.price,S=r.scanner,plan=r.plan;
  set('sdSymbol',symbol||'Market');set('sdPrice',fmt(P,P));
  set('sdAsOf','Last closed candle '+new Date(r.asOf).toLocaleString()+' · '+(r.strategy.projection?'projection: '+r.strategy.name+' · '+r.strategy.projection.note:'no projection: no strategy fits this market'));
  // Call banner
  set('sdAction',plan.action);desk.dataset.action=plan.action;
  const st=r.strategy;
  set('sdActionSub',plan.action==='WAIT'?'Strategy: '+st.name+' · no trade until it is proven and triggers':'Strategy: '+st.name+' · '+(plan.action==='BUY'?'enter long now':'enter short now'));
  set('stName',st.name);set('stRegime','Market state: '+st.regime);set('stHow',st.how||'No strategy fits this market right now. Waiting is a position too.');
  const rec=st.record;
  set('stRecord',rec&&rec.trades?rec.wins+' won · '+rec.losses+' lost':'No past signals');
  set('stWin',rec&&rec.winRate!==null?Math.round(rec.winRate*100)+'%'+(rec.trades<12?' (too few)':''):'—');tone('stWin',rec&&rec.winRate!==null?(rec.winRate>=st.minWin?'hi':rec.winRate>=.45?'mid':'lo'):null);
  set('stExp',rec&&rec.trades?(rec.expectancy>=0?'+':'')+rec.expectancy.toFixed(2)+' R':'—');
  set('stFilter',st.paused?'⏸ Paused by live results':st.proven?'✅ Passed':'⛔ Not passed');tone('stFilter',st.proven?'hi':'lo');
  const dots=$('stRecent');if(dots){dots.replaceChildren(...(rec?.recent||[]).map(t=>{const b=document.createElement('i');b.className=t.r>0?'win':'loss';b.title=t.side.toUpperCase()+' '+new Date(t.time).toLocaleString()+' · '+(t.r>0?'won':'lost')+' '+t.r.toFixed(2)+' R';return b;}));}
  const lj=journalData?.stats,lv=st.id&&lj?lj[st.id]:null;
  set('stLive',!lj?(journalError?'Live record not available yet':'Sign in to see the live record'):!lv||!lv.trades?'No closed live signals yet'+(lv?.open?' · '+lv.open+' open':''):lv.wins+' won · '+lv.losses+' lost · '+Math.round(lv.winRate*100)+'% · '+(lv.expectancy>=0?'+':'')+lv.expectancy.toFixed(2)+' R'+(lv.open?' · '+lv.open+' open':''));
  tone('stLive',lv&&lv.trades?(lv.expectancy>0?'hi':'lo'):null);
  const la=lj?.all;set('stLiveAll',la&&la.trades?la.wins+' won · '+la.losses+' lost · '+Math.round(la.winRate*100)+'%':'—');
  const ld=$('stLiveRecent');if(ld){ld.replaceChildren(...(journalData?.recent||[]).slice(0,10).map(t=>{const b=document.createElement('i');b.className=t.status==='open'?'open':t.status==='win'?'win':'loss';b.title=STRATEGIES[t.strategy].name+' '+t.side.toUpperCase()+' '+new Date(t.candle_at).toLocaleString()+' · '+t.status;return b;}));}
  for(const k of ['pullback','breakout','range','counter']){const li=$('st_'+k);if(!li)continue;li.classList.toggle('active',st.id===k);const v=st.records[k];const tag=li.querySelector('small');if(tag)tag.textContent=k==='counter'?'off for safety':!v||!v.trades?'no signals yet':v.trades<12?v.wins+' of '+v.trades+' · too few':Math.round(v.winRate*100)+'% of '+v.trades;}
  // Buy/Sell cards
  for(const k of ['buy','sell']){const s=r[k],live=plan.action===k.toUpperCase();
   set('sd'+k+'Prob',pctTxt(s.probability));set('sd'+k+'Grade',live?s.letter+' · '+s.label:'Info only · no trade');set('sd'+k+'Fires',live?fires(s.fires):'—');
   set('sd'+k+'Win',pctTxt(s.winRate));set('sd'+k+'Exp',(s.expectancy>=0?'+':'')+s.expectancy.toFixed(2)+' R');
   const bar=$('sd'+k+'Bar');if(bar)bar.style.width=Math.round(s.probability*100)+'%';
   const card=$('sd'+k+'Card');if(card)card.dataset.grade=s.letter;
  }
  set('sdSamples','Based on '+r.samples+' similar past setups on this market. Win = target (1.5 ATR) hit before stop (1 ATR) within '+r.minutes+' min.');
  // Plan
  set('sdEntry',fmt(plan.entry,P));set('sdZone',fmt(plan.zone[0],P)+' – '+fmt(plan.zone[1],P));set('sdStop',fmt(plan.stop,P));set('sdTp1',fmt(plan.tp1,P));set('sdTp2',fmt(plan.tp2,P));set('sdRR','1 : '+plan.rr.toFixed(1));
  set('sdPlanSide',plan.action==='WAIT'?'Best side if triggered: '+plan.side.toUpperCase():plan.side.toUpperCase()+' plan');
  const why=$('sdWhy');if(why){why.replaceChildren(...plan.why.map(t=>{const li=document.createElement('li');li.textContent=t;return li;}));}
  // Scanner
  set('obTrend',S.trend==='Bearish'?'▼ Bearish trend':S.trend==='Bullish'?'▲ Bullish trend':'◆ Range');tone('obTrend',S.trend==='Bearish'?'down':S.trend==='Bullish'?'up':'neutral');
  set('obHighs',S.highs);set('obLows',S.lows);set('obHighLabel',S.highLabel+' current');set('obLowLabel',S.lowLabel+' current');set('obHigh',fmt(S.high,P));set('obLow',fmt(S.low,P));set('obState',S.state);
  if(S.trend==='Range'){set('obCont','No trend');tone('obCont',null);}else rateCell('obCont',S.continuation);set('obStreak',String(S.streak));tone('obStreak',S.trend==='Bearish'?'down':S.trend==='Bullish'?'up':'neutral');
  rateCell('obRetBosUp',S.retestBosUp);rateCell('obRetUp',S.retestUp);rateCell('obRetBosDown',S.retestBosDown);rateCell('obRetDown',S.retestDown);
  set('obRating',fires(r.overall.fires));
  // Chart
  if(ensureChart()){
   const t=x=>Math.floor(x/1000),view=r.candles.slice(-240);
   candles.setData(view.map(c=>({time:t(c.timestamp),open:c.open,high:c.high,low:c.low,close:c.close})));
   mid.setData(r.projection.map(p=>({time:t(p.time),value:p.mid})));bandHi.setData(r.projection.map(p=>({time:t(p.time),value:p.high})));bandLo.setData(r.projection.map(p=>({time:t(p.time),value:p.low})));
   mid.applyOptions({color:plan.side==='buy'?'#22e584':'#ff5d73'});
   for(const l of lines)candles.removePriceLine(l);lines=[];
   const add=(price,color,title,style=2)=>{if(Number.isFinite(price))lines.push(candles.createPriceLine({price,color,lineWidth:1,lineStyle:style,axisLabelVisible:true,title}));};
   add(S.high,'#ffb347',S.highLabel,1);add(S.low,'#ffb347',S.lowLabel,1);
   if(plan.action!=='WAIT'){add(plan.entry,'#e8f5ee','Entry',0);add(plan.stop,'#ff5d73','Stop');add(plan.tp1,'#22e584','TP1');add(plan.tp2,'#22e584','TP2');}
   const key=symbol+'|'+r.step;if(key!==identity){identity=key;const lp=r.projection.at(-1),last=t(lp?lp.time:r.candles.at(-1).timestamp),span=r.step/1000;chart.timeScale().setVisibleRange({from:last-span*(90+r.horizon),to:last+span*2});}
  }
  maybeAlert(r,symbol);
 }

 let lastAlert='';
 function maybeAlert(r,symbol){const key=symbol+'|'+r.plan.action+'|'+r.asOf;if(r.plan.action==='WAIT'||lastAlert===key)return;const first=!lastAlert;lastAlert=key;if(first)return;
  try{if($('notify')?.checked&&window.Notification?.permission==='granted')new Notification('Making Money · '+r.plan.action+' '+symbol,{body:'Entry '+fmt(r.plan.entry,r.price)+' · Stop '+fmt(r.plan.stop,r.price)+' · TP1 '+fmt(r.plan.tp1,r.price)});}catch{}}

 function label(){const sel=$('pair');return sel?.selectedOptions?.[0]?.textContent||sel?.value||'Market';}
 /* Live journal: every real BUY/SELL is sent to the server, which re-checks it on
  * Kraken data and grades it later. The record comes back here and feeds the pause rule. */
 let journalError=false,journalData=null,journalKey='',journalAt=0,lastRows=null,lastDetail=null;const posted=new Set();
 const liveFrom=j=>j?.rolling||null;
 async function refreshJournal(d,force){const key=d.symbol+'|'+d.minutes;if(!window.MMCall||!window.MMAuthHeaders?.().Authorization)return;
  if(!force&&key===journalKey&&Date.now()-journalAt<30000)return;journalKey=key;journalAt=Date.now();
  try{const j=await window.MMCall('journal',{symbol:d.symbol,minutes:d.minutes},'GET');if(journalKey!==key)return;journalData=j;journalError=false;}catch{journalError=true;}if(lastRows)run(lastRows,lastDetail);}
 function postSignal(r,d){const st=r.strategy;if(!st||st.rawAction==='WAIT'||!window.MMCall||!window.MMAuthHeaders?.().Authorization)return;
  const k=d.symbol+'|'+d.minutes+'|'+st.id+'|'+r.asOf;if(posted.has(k))return;posted.add(k);
  window.MMCall('journal-signal',{symbol:d.symbol,minutes:d.minutes,strategy:st.id,side:st.rawAction.toLowerCase(),candleAt:r.asOf}).then(()=>refreshJournal(d,true)).catch(()=>{});}
 function run(rows,d){const r=analyze(rows.slice(-WINDOW),{minutes:30,live:journalData&&journalKey===d.symbol+'|'+d.minutes?liveFrom(journalData):null});render(r,lastSymbol);return r;}
 window.addEventListener('mmprices',e=>{const d=e.detail||{};if(!Array.isArray(d.rows))return;lastSymbol=label();lastRows=d.rows;lastDetail=d;
  try{const r=run(d.rows,d);if(r.ready)postSignal(r,d);}catch(err){set('sdEmptyText','Signal desk error: '+err.message);}
  refreshJournal(d,false);});
 window.addEventListener('mmpricesinvalid',e=>{lastResult=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText',(e.detail?.message||'Prices could not be verified.')+' The previous call is no longer valid.');});
 window.addEventListener('mmtick',e=>{const r=e.detail?.row;if(!r||!lastResult)return;set('sdPrice',fmt(r.close,r.close));
  if(candles){try{candles.update({time:Math.floor(r.timestamp/1000),open:r.open,high:r.high,low:r.low,close:r.close});}catch{}}
  const el=$('sdPrice');if(el){const prev=Number(el.dataset.v);el.dataset.v=r.close;el.classList.remove('tickUp','tickDown');void el.offsetWidth;if(prev)el.classList.add(r.close>=prev?'tickUp':'tickDown');}});
 document.addEventListener('DOMContentLoaded',()=>{
  $('sdStart')?.addEventListener('click',()=>$('live')?.click());setTimeout(()=>set('sdSymbol',label()),0);$('pair')?.addEventListener('change',()=>set('sdSymbol',label()));
  const reset=()=>{lastResult=null;identity='';journalData=null;journalKey='';lastRows=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText','Press Start to stream '+label()+' live.');};
  $('pair')?.addEventListener('change',reset);$('tf')?.addEventListener('change',reset);
 });
})();
