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
  sel.replaceChildren(...groups.values());sel.value='BTCUSD';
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
   error:msg=>{feedStatus('Feed error','error');window.dispatchEvent(new CustomEvent('mmpricesinvalid',{detail:{message:msg}}));}
  });
 }
 window.MMstopAnalysis=()=>stop(false);
 window.MMMonitorState=()=>({active:running,symbol:$('pair').value,minutes:minutes()});

  /* TradingView indicator: invite-only for members. Members save their TradingView
  * username; the owner sees who to add and who to remove. */
 const tvMsg=t=>{$('tvFeedback').textContent=t;};
 function tvList(title,rows,empty){const box=document.createElement('div');const h=document.createElement('h4');h.textContent=title+' ('+rows.length+')';box.append(h);
  if(!rows.length){const p=document.createElement('p');p.className='small';p.textContent=empty;box.append(p);return box;}
  const ul=document.createElement('ul');ul.className='tvNames';for(const r of rows){const li=document.createElement('li');li.textContent=r.username+' · '+r.status+(r.trialEnds?' · trial ends '+new Date(r.trialEnds).toLocaleDateString():'');ul.append(li);}box.append(ul);return box;}
 async function ownerTvList(){try{const r=await window.MMCall('tradingview-members',null,'GET');$('tvLists').replaceChildren(tvList('Paid · add / keep',r.grant,'Nobody yet.'),tvList('On free trial · not yet',r.scheduled,'None.'),tvList('Remove',r.remove,'Nobody to remove.'));}catch(e){$('tvLists').textContent=e.message;}}
 async function openTv(){const d=$('tvDialog');if(!d.open)d.showModal();$('appMenu').open=false;tvMsg('');
  const acct=window.MMAccount||{},owner=acct.role==='owner';$('tvOwner').hidden=!owner;$('tvForm').hidden=owner;
  if(!window.MMAuth?.hasSession?.()){tvMsg('Sign in and start your membership to get access.');return;}
  if(owner){tvMsg('You are the owner: you always have access. The member list is below.');ownerTvList();return;}
  $('tvUsername').value=acct.tradingview||'';
  if(acct.tradingview)tvMsg(acct.access?.status==='subscribed'?'Saved: '+acct.tradingview+'. The owner adds you to the indicator; you will get a TradingView notification.':'Saved: '+acct.tradingview+'. You get the indicator after your first US$500 payment (not during the free trial).');}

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
  for(const b of document.querySelectorAll('[data-open-tv]'))b.addEventListener('click',openTv);
  $('closeTv').onclick=()=>$('tvDialog').close();
  $('tvForm').onsubmit=async e=>{e.preventDefault();if(!window.MMCall||!window.MMAuth?.hasSession?.()){tvMsg('Sign in first.');return;}$('tvSave').disabled=true;
   try{const r=await window.MMCall('tradingview',{username:$('tvUsername').value});if(window.MMAccount)window.MMAccount.tradingview=r.username;tvMsg(r.username?'Saved. The owner adds '+r.username+' to the indicator once your membership is paid (not during the free trial).':'Username removed.');}catch(err){tvMsg(err.message);}finally{$('tvSave').disabled=false;}};
  $('tvRefresh').onclick=ownerTvList;
  let acknowledged=false;try{acknowledged=localStorage.getItem('making-money-notice-v1')==='seen';}catch{}
  $('riskNotice').hidden=acknowledged;$('acknowledgeRisk').onclick=()=>{try{localStorage.setItem('making-money-notice-v1','seen');}catch{}$('riskNotice').hidden=true;};
  // Warn if a running feed goes quiet (crypto ticks constantly; markets can be closed).
  setInterval(()=>{if(running&&lastTick&&Date.now()-lastTick>120000)feedStatus('No new prices for 2+ min · market may be closed','wait');},30000);
  window.addEventListener('pagehide',()=>feed?.stop());
 });
})();
