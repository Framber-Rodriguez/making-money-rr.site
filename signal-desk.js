/* Making Money · Signal Desk (page)
 * © Making Money. All rights reserved. Proprietary — see LICENSE.
 * The strategy engine runs on the Making Money server. This page only shows the
 * result to members and the owner: the call, the strategy in use, its record,
 * the entry plan and the projected path. The chart itself streams from Kraken.
 */
(() => {
 if(typeof window==='undefined'||typeof document==='undefined')return;
 const STRATEGIES={pullback:{name:'Pullback'},breakout:{name:'Breakout'},range:{name:'Range'},counter:{name:'Counter-trend'}};
 const level=p=>p===null?'—':p>=.65?'HIGH':p>=.45?'MEDIUM':'LOW';
 function dp(p){return p>=1000?2:p>=10?3:p>=1?4:6;}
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
   const t=x=>Math.floor(x/1000),view=(lastRows||[]).filter(c=>c.timestamp<=r.asOf).slice(-240);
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
 /* Server Signal Desk: the engine and the live journal (which can pause a strategy)
  * both run on the server; one result per closed candle is shared by all members. */
 let journalError=false,journalData=null,lastRows=null,lastDetail=null,want='',retry=null;
 const signedIn=()=>!!(window.MMCall&&window.MMAuthHeaders?.().Authorization);
 async function fetchDesk(d,attempt=0){
  const key=d.symbol+'|'+d.minutes+'|'+(d.rows.at(-1)?.timestamp||0);want=key;clearTimeout(retry);
  if(!signedIn()){lastResult=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText','Sign in as a member to see the signal. Free trial Monday to Thursday, then US$500/month.');return;}
  try{
   const v=await window.MMCall('desk',{symbol:d.symbol,minutes:d.minutes},'GET');if(want!==key)return;
   journalData=v.journal;journalError=!v.journal;
   render(v.result,lastSymbol);
   // Kraken can publish the closed candle a few seconds after the page sees it.
   if(v.result?.asOf<d.rows.at(-1)?.timestamp&&attempt<3)retry=setTimeout(()=>fetchDesk(d,attempt+1),8000);
  }catch(err){if(want!==key)return;lastResult=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText',err.status===402||err.status===401?err.message:'Signal desk unavailable: '+err.message+' Retrying…');
   if(err.status!==402&&err.status!==401&&attempt<3)retry=setTimeout(()=>fetchDesk(d,attempt+1),10000);}
 }
 window.addEventListener('mmprices',e=>{const d=e.detail||{};if(!Array.isArray(d.rows))return;lastSymbol=label();lastRows=d.rows;lastDetail=d;fetchDesk(d);});
 let wasAllowed=null;window.addEventListener('mmaccess',()=>{const a=!!window.MMAuth?.signedIn?.();if(a!==wasAllowed){wasAllowed=a;if(lastDetail)fetchDesk(lastDetail);}});
 window.addEventListener('mmpricesinvalid',e=>{lastResult=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText',(e.detail?.message||'Prices could not be verified.')+' The previous call is no longer valid.');});
 window.addEventListener('mmtick',e=>{const r=e.detail?.row;if(!r||!lastResult)return;set('sdPrice',fmt(r.close,r.close));
  if(candles){try{candles.update({time:Math.floor(r.timestamp/1000),open:r.open,high:r.high,low:r.low,close:r.close});}catch{}}
  const el=$('sdPrice');if(el){const prev=Number(el.dataset.v);el.dataset.v=r.close;el.classList.remove('tickUp','tickDown');void el.offsetWidth;if(prev)el.classList.add(r.close>=prev?'tickUp':'tickDown');}});
 document.addEventListener('DOMContentLoaded',()=>{
  $('sdStart')?.addEventListener('click',()=>$('live')?.click());setTimeout(()=>set('sdSymbol',label()),0);$('pair')?.addEventListener('change',()=>set('sdSymbol',label()));
  const reset=()=>{lastResult=null;identity='';journalData=null;want='';clearTimeout(retry);lastRows=null;lastDetail=null;$('signalDesk')?.classList.remove('hasData');set('sdEmptyText','Press Start to stream '+label()+' live.');};
  $('pair')?.addEventListener('change',reset);$('tf')?.addEventListener('change',reset);
 });
})();
