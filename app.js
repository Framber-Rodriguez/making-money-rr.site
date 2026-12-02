/* Making Money · page controller
 * Connects the selected market's live feed to the Signal Desk.
 * The chart and price update on every tick; the signal is recalculated
 * every time a candle closes.
 */
(() => {
 const $=id=>document.getElementById(id),Feed=window.MMLiveFeed;
 const TF={'1 minute':1,'5 minutes':5,'15 minutes':15,'30 minutes':30,'1 hour':60};
 let feed=null,running=false,lastClosedAt=0,lastTick=0;

 const market=()=>Feed.byId($('pair').value),minutes=()=>TF[$('tf').value]||5;
 function feedStatus(text,state){const el=$('sdFeed');if(!el)return;el.textContent=text;el.dataset.state=state||'';}

 function fillMarkets(){
  const sel=$('pair'),groups=new Map();
  for(const m of Feed.MARKETS){if(!groups.has(m.group)){const g=document.createElement('optgroup');g.label=m.group;groups.set(m.group,g);}const o=document.createElement('option');o.value=m.id;o.textContent=m.name;groups.get(m.group).append(o);}
  const keep=sel.value;sel.replaceChildren(...groups.values());sel.value=keep&&Feed.byId(keep)&&[...sel.options].some(o=>o.value===keep)?keep:'MT5:XAUUSD';
 }

 function onUpdate(rows){
  const step=minutes()*60000,last=rows.at(-1),forming=last.timestamp+step>Date.now();
  const closed=forming?rows.slice(0,-1):rows;
  if(closed.length&&closed.at(-1).timestamp!==lastClosedAt){
   lastClosedAt=closed.at(-1).timestamp;
   window.dispatchEvent(new CustomEvent('mmprices',{detail:{rows:closed,symbol:market().id,minutes:minutes()}}));
  }
  lastTick=Date.now();
  window.dispatchEvent(new CustomEvent('mmtick',{detail:{row:{...last},forming}}));
 }

 function stop(remember){
  feed?.stop();feed=null;lastClosedAt=0;
  if(running){running=false;window.dispatchEvent(new CustomEvent('mmstop',{detail:{remember}}));}
  $('live').disabled=false;$('pauseLive').disabled=true;feedStatus('Stopped','off');
 }
 function start(){
  const m=market();if(!m)return;
  feed?.stop();lastClosedAt=0;running=true;$('live').disabled=true;$('pauseLive').disabled=false;
  window.dispatchEvent(new CustomEvent('mmstart'));
  feedStatus('Connecting…','wait');
  feed=Feed.connect(m,minutes(),{
   update:onUpdate,status:feedStatus,
   error:msg=>{feedStatus('Feed error','error');window.dispatchEvent(new CustomEvent('mmpricesinvalid',{detail:{message:msg}}));if(/MT5|bridge/i.test(msg))openData(msg);}
  });
 }
 window.MMstopAnalysis=()=>stop(false);
 window.MMMonitorState=()=>({active:running,symbol:$('pair').value,minutes:minutes()});

 /* MT5 bridge: connection code dialog and the list of symbols MT5 is sending */
 function openData(message){const d=$('dataDialog');$('bridgeCode').value=Feed.connectionCode()||'Connecting to server… reopen in a moment.';$('dataFeedback').textContent=message||'';if(!d.open)d.showModal();$('appMenu').open=false;refreshSymbols(true);}
 async function refreshSymbols(report){
  if(!window.MMSupabase)return;
  try{const list=await Feed.listMt5();
   if(list.length){Feed.setMt5Symbols(list.map(r=>r.symbol));fillMarkets();paintWatch();}
   const live=list.filter(r=>r.age_s<20);
   if(report)$('bridgeStatus').textContent=!list.length?'Waiting for MT5… nothing received yet with this code.':live.length?'● Connected · receiving '+live.length+' symbol'+(live.length>1?'s':'')+': '+live.map(r=>r.symbol).slice(0,12).join(', ')+(live.length>12?'…':''):'MT5 is offline (last update '+Math.round(Math.min(...list.map(r=>r.age_s))/60)+' min ago). Open MT5 with the bridge running.';
   $('bridgeStatus').dataset.state=live.length?'live':'wait';
  }catch(e){if(report){$('bridgeStatus').textContent=e.message;$('bridgeStatus').dataset.state='error';}}
 }

 /* Watchlist */
 let watch=[];
 function loadWatch(){try{const raw=JSON.parse(localStorage.getItem('mm-watch-v2')||'[]');watch=Array.isArray(raw)?raw.filter(id=>Feed.byId(id)).slice(0,12):[];}catch{watch=[];}}
 function saveWatch(){try{localStorage.setItem('mm-watch-v2',JSON.stringify(watch));}catch{}}
 function paintWatch(){
  const host=$('watchlist');host.replaceChildren();
  for(const id of watch){const chip=document.createElement('span'),open=document.createElement('button'),remove=document.createElement('button');chip.className='chip'+(id===$('pair').value?' active':'');
   open.type=remove.type='button';open.textContent=Feed.byId(id).name;open.onclick=()=>{$('pair').value=id;$('pair').dispatchEvent(new Event('change'));};
   remove.textContent='×';remove.className='chipX';remove.setAttribute('aria-label','Remove '+open.textContent);remove.onclick=()=>{watch=watch.filter(x=>x!==id);saveWatch();paintWatch();};
   chip.append(open,remove);host.append(chip);}
  if(!watch.length){const p=document.createElement('span');p.className='small';p.textContent='Save markets here to switch quickly.';host.append(p);}
  $('watchSave').textContent=watch.includes($('pair').value)?'★ Saved':'☆ Save market';
 }

 document.addEventListener('DOMContentLoaded',()=>{
  fillMarkets();loadWatch();paintWatch();
  $('live').addEventListener('click',start);
  $('pauseLive').addEventListener('click',()=>stop(true));
  for(const id of ['pair','tf'])$(id).addEventListener('change',()=>{paintWatch();if(running)start();});
  $('watchSave').onclick=()=>{const id=$('pair').value;watch=watch.includes(id)?watch.filter(x=>x!==id):[...watch,id].slice(-12);saveWatch();paintWatch();};
  $('notify').addEventListener('change',async e=>{if(e.target.checked&&window.Notification&&Notification.permission!=='granted'){const p=await Notification.requestPermission().catch(()=>'denied');if(p!=='granted'){e.target.checked=false;feedStatus('Alerts blocked by browser','error');}}});
  for(const b of document.querySelectorAll('[data-open-data]'))b.addEventListener('click',()=>openData());
  $('closeData').onclick=()=>$('dataDialog').close();
  $('copyCode').onclick=async()=>{const v=Feed.connectionCode();if(!v)return;try{await navigator.clipboard.writeText(v);$('dataFeedback').textContent='Copied. Paste it into the EA\'s ConnectionCode.';}catch{$('bridgeCode').select();$('dataFeedback').textContent='Select the code and copy it.';}};
  $('useCode').onclick=()=>{const parts=$('pasteCode').value.trim().split('|'),k=parts.at(-1);if(!k||k.length<24){$('dataFeedback').textContent='Paste the full connection code you put in MT5.';return;}Feed.setKey(k);$('bridgeCode').value=Feed.connectionCode();$('pasteCode').value='';$('dataFeedback').textContent='This device now uses the same MT5 connection.';refreshSymbols(true);if(running)start();};
  window.addEventListener('mmserver',()=>refreshSymbols(false));setInterval(()=>{if(window.MMAuth?.signedIn())refreshSymbols($('dataDialog').open);},30000);
  let acknowledged=false;try{acknowledged=localStorage.getItem('making-money-notice-v1')==='seen';}catch{}
  $('riskNotice').hidden=acknowledged;$('acknowledgeRisk').onclick=()=>{try{localStorage.setItem('making-money-notice-v1','seen');}catch{}$('riskNotice').hidden=true;};
  // Warn if a running feed goes quiet (crypto ticks constantly; markets can be closed).
  setInterval(()=>{if(running&&lastTick&&Date.now()-lastTick>120000)feedStatus('No new prices for 2+ min · market may be closed','wait');},30000);
  window.addEventListener('pagehide',()=>feed?.stop());
 });
})();
