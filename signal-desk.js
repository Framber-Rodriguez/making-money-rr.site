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
  let ups=0,buyR=[],sellR=[];const path=Array.from({length:H},()=>[]);
  for(const {i} of analogs){if(closes[i+H]>closes[i])ups++;buyR.push(simulate(data,i,'buy',atr[i],H));sellR.push(simulate(data,i,'sell',atr[i],H));for(let k=1;k<=H;k++)path[k-1].push((closes[i+k]-closes[i])/atr[i]);}
  const m=analogs.length,buyP=m?(ups+1)/(m+2):.5,sellP=1-buyP,avg=x=>x.reduce((s,v)=>s+v,0)/(x.length||1);
  const buyExp=avg(buyR),sellExp=avg(sellR),buyWin=buyR.filter(x=>x>0).length/(buyR.length||1),sellWin=sellR.filter(x=>x>0).length/(sellR.length||1);
  const buy={side:'buy',probability:buyP,winRate:buyWin,expectancy:buyExp,...grade(buyExp,buyP)},sell={side:'sell',probability:sellP,winRate:sellWin,expectancy:sellExp,...grade(sellExp,sellP)};

  // Projected path: median move with 25–75% band, smoothed, in price units.
  const projection=path.map((v,k)=>({time:data[now].timestamp+(k+1)*step,mid:price+median(v)*a,low:price+quantile(v,.25)*a,high:price+quantile(v,.75)*a}));
  for(let k=1;k<projection.length-1;k++)projection[k].mid=(projection[k-1].mid+projection[k].mid*2+projection[k+1].mid)/4;
  projection.unshift({time:data[now].timestamp,mid:price,low:price,high:price});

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
  return {ready:true,asOf:data[now].timestamp,step,horizon:H,minutes:Math.round(H*step/60000),price,atr:a,score:sNow,rsi:rsi[now],samples:m,buy,sell,plan,scanner,projection,
   overall:{fires:Math.max(buy.fires,sell.fires)},candles:data};
 }
 function dp(p){return p>=1000?2:p>=10?3:p>=1?4:6;}

 const api={analyze,structure,ema,atrSeries,rsiSeries,simulate,dp,level};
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
  set('sdAsOf','Last closed candle '+new Date(r.asOf).toLocaleString()+' · projection '+r.minutes+' min ('+r.horizon+' candles)');
  // Call banner
  set('sdAction',plan.action);desk.dataset.action=plan.action;
  set('sdActionSub',plan.action==='WAIT'?'No confirmed edge right now — wait for a trigger':plan.action==='BUY'?'Enter long now · '+r.buy.letter+' setup':'Enter short now · '+r.sell.letter+' setup');
  // Buy/Sell cards
  for(const k of ['buy','sell']){const s=r[k];
   set('sd'+k+'Prob',pctTxt(s.probability));set('sd'+k+'Grade',s.letter+' · '+s.label);set('sd'+k+'Fires',fires(s.fires));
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
   const key=symbol+'|'+r.step;if(key!==identity){identity=key;const last=t(r.projection.at(-1).time),span=r.step/1000;chart.timeScale().setVisibleRange({from:last-span*(90+r.horizon),to:last+span*2});}
  }
  maybeAlert(r,symbol);
 }

 let lastAlert='';
 function maybeAlert(r,symbol){const key=symbol+'|'+r.plan.action+'|'+r.asOf;if(r.plan.action==='WAIT'||lastAlert===key)return;const first=!lastAlert;lastAlert=key;if(first)return;
  try{if($('notify')?.checked&&window.Notification?.permission==='granted')new Notification('Making Money · '+r.plan.action+' '+symbol,{body:'Entry '+fmt(r.plan.entry,r.price)+' · Stop '+fmt(r.plan.stop,r.price)+' · TP1 '+fmt(r.plan.tp1,r.price)});}catch{}}

 function label(){const sel=$('pair');return sel?.selectedOptions?.[0]?.textContent||sel?.value||'Market';}
 window.addEventListener('mmprices',e=>{const d=e.detail||{};if(!Array.isArray(d.rows))return;lastSymbol=label();try{render(analyze(d.rows,{minutes:30}),lastSymbol);}catch(err){set('sdEmptyText','Signal desk error: '+err.message);}});
 window.addEventListener('mmpricesinvalid',e=>{lastResult=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText',(e.detail?.message||'Prices could not be verified.')+' The previous call is no longer valid.');});
 window.addEventListener('mmtick',e=>{const r=e.detail?.row;if(!r||!lastResult)return;set('sdPrice',fmt(r.close,r.close));
  if(candles){try{candles.update({time:Math.floor(r.timestamp/1000),open:r.open,high:r.high,low:r.low,close:r.close});}catch{}}
  const el=$('sdPrice');if(el){const prev=Number(el.dataset.v);el.dataset.v=r.close;el.classList.remove('tickUp','tickDown');void el.offsetWidth;if(prev)el.classList.add(r.close>=prev?'tickUp':'tickDown');}});
 document.addEventListener('DOMContentLoaded',()=>{
  $('sdStart')?.addEventListener('click',()=>$('live')?.click());setTimeout(()=>set('sdSymbol',label()),0);$('pair')?.addEventListener('change',()=>set('sdSymbol',label()));
  const reset=()=>{lastResult=null;identity='';$('signalDesk')?.classList.remove('hasData');set('sdEmptyText','Press Start to stream '+label()+' live.');};
  $('pair')?.addEventListener('change',reset);$('tf')?.addEventListener('change',reset);
 });
})();
