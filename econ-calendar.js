/* Making Money · Economic events
 * © Making Money. All rights reserved.
 * Scheduled news that moves markets (Fed decisions, CPI, jobs reports…), with a live
 * countdown to the next high-impact event, in the visitor's own time zone. The list
 * comes from the Making Money server (refreshed hourly from the public weekly calendar).
 */
(() => {
 const $=id=>document.getElementById(id);
 const FLAG={USD:'🇺🇸',EUR:'🇪🇺',GBP:'🇬🇧',JPY:'🇯🇵',AUD:'🇦🇺',NZD:'🇳🇿',CAD:'🇨🇦',CHF:'🇨🇭',CNY:'🇨🇳',ALL:'🌐'};
 const AFTER=30*60000,SOON=60*60000;
 let updatedAt=0,stale=false;
 function updated(){const u=$('ecUpdated');if(u&&updatedAt)u.textContent=L('Times in your time zone (','Horas en tu zona horaria (')+tzName()+L('). Updated ','). Actualizado ')+new Date(updatedAt).toLocaleTimeString(loc(), {hour:'numeric',minute:'2-digit'})+(stale?L(' · showing the last saved copy',' · mostrando la última copia guardada'):'')+'.';}
 let events=[],offset=0,filter={impact:'High',country:'ALL'},loadedAt=0,failed=false;
 const now=()=>Date.now()+offset;
 const isEs=()=>document.getElementById('language')?.value==='es',L=(en,es)=>isEs()?es:en,loc=()=>isEs()?'es':[];
 const tzName=()=>{try{return new Intl.DateTimeFormat([], {timeZoneName:'short'}).formatToParts(new Date()).find(p=>p.type==='timeZoneName')?.value||'';}catch{return '';}};
 const dayFmt=t=>new Date(t).toLocaleDateString(loc(), {weekday:'long',month:'long',day:'numeric'});
 const timeFmt=t=>new Date(t).toLocaleTimeString(loc(), {hour:'numeric',minute:'2-digit'});
 const when=t=>new Date(t).toLocaleString(loc(), {weekday:'long',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 const shown=e=>(filter.impact==='Medium'?['High','Medium']:['High']).includes(e.impact)&&(filter.country==='ALL'||e.country===filter.country);
 // Events released at the same minute by the same country count as one moment.
 function groups(list){const out=[];for(const e of list){const g=out.at(-1);if(g&&g.at===e.at&&g.country===e.country)g.items.push(e);else out.push({at:e.at,country:e.country,items:[e]});}return out;}
 const name=g=>g.items[0].title+(g.items.length>1?' + '+(g.items.length-1)+L(' more',' más'):'');
 function split(ms){ms=Math.max(0,ms);const s=Math.floor(ms/1000);return {d:Math.floor(s/86400),h:Math.floor(s%86400/3600),m:Math.floor(s%3600/60),s:s%60};}
 const two=n=>String(n).padStart(2,'0');

 function tick(){
  const t=now(),high=groups(events.filter(e=>e.impact==='High'&&shown(e)));
  const next=high.find(g=>g.at>t),just=[...high].reverse().find(g=>g.at<=t&&t-g.at<AFTER);
  const card=$('ecNext');if(!card)return;
  card.dataset.state=!next?'none':next.at-t<SOON?'soon':'later';
  if(next){
   const c=split(next.at-t);
   $('ecNextTitle').textContent=(FLAG[next.country]||'')+' '+next.country+' · '+name(next);
   $('ecNextWhen').textContent=when(next.at)+' '+tzName();
   $('ecD').textContent=c.d;$('ecH').textContent=two(c.h);$('ecM').textContent=two(c.m);$('ecS').textContent=two(c.s);
   $('ecClock').hidden=false;
  }else{
   $('ecNextTitle').textContent=failed&&!events.length?L('Calendar unavailable right now','El calendario no está disponible ahora'):L('No more high-impact events this week','No quedan eventos de alto impacto esta semana');
   $('ecNextWhen').textContent=failed&&!events.length?L('Retrying in a few minutes.','Reintentando en unos minutos.'):L('Next week’s calendar is published on Sunday.','El calendario de la próxima semana se publica el domingo.');
   $('ecClock').hidden=true;
  }
  const j=$('ecJust');if(j){j.hidden=!just;if(just){const m=Math.max(0,Math.round((t-just.at)/60000)),what=(FLAG[just.country]||'')+' '+just.country+' · '+name(just);j.textContent=L('⚡ Just released '+m+' min ago: '+what+'. Markets can stay volatile for a while.','⚡ Publicado hace '+m+' min: '+what+'. Los mercados pueden seguir volátiles un rato.');}}
  // Warning on the Signal Desk: US news moves crypto and gold too.
  const usd=groups(events.filter(e=>e.impact==='High'&&e.country==='USD')),soon=usd.find(g=>g.at>t&&g.at-t<SOON),recent=[...usd].reverse().find(g=>g.at<=t&&t-g.at<AFTER);
  const w=$('econDeskAlert');if(w){const g=soon||recent;w.hidden=!g;if(g){const m=soon?Math.max(1,Math.ceil((soon.at-t)/60000)):Math.round((t-recent.at)/60000);w.textContent=soon?L('⚠ High-impact news in '+m+' min: 🇺🇸 '+name(soon)+' ('+timeFmt(soon.at)+'). Prices can jump both ways — many traders wait until it passes.','⚠ Noticia de alto impacto en '+m+' min: 🇺🇸 '+name(soon)+' ('+timeFmt(soon.at)+'). El precio puede saltar en ambas direcciones; muchos traders esperan a que pase.'):L('⚠ 🇺🇸 '+name(recent)+' was released '+m+' min ago. Expect fast, unusual moves.','⚠ 🇺🇸 '+name(recent)+' se publicó hace '+m+' min. Espera movimientos rápidos y fuera de lo normal.');}}
 }

 function list(){
  const box=$('ecList');if(!box)return;const t=now(),rows=events.filter(e=>shown(e)||e.impact==='Holiday'&&(filter.country==='ALL'||e.country===filter.country)).filter(e=>e.at>t-AFTER);
  if(!rows.length){const p=document.createElement('p');p.className='small';p.textContent=failed&&!events.length?L('The calendar could not be loaded. Retrying…','No se pudo cargar el calendario. Reintentando…'):L('No events left this week for this filter. Next week’s calendar appears on Sunday.','No quedan eventos esta semana con este filtro. El calendario de la próxima semana aparece el domingo.');box.replaceChildren(p);return;}
  const out=[];let day='';
  for(const e of rows){const d=dayFmt(e.at);if(d!==day){day=d;const h=document.createElement('h4');h.className='ecDay';h.textContent=d;out.push(h);}
   const row=document.createElement('div');row.className='ecRow'+(e.at<=t?' past':'');row.dataset.impact=e.impact;
   const time=document.createElement('span');time.className='ecTime';time.textContent=e.impact==='Holiday'?L('All day','Todo el día'):timeFmt(e.at);
   const cur=document.createElement('span');cur.className='ecCur';cur.textContent=(FLAG[e.country]||'')+' '+e.country;
   const imp=document.createElement('span');imp.className='ecImp';imp.textContent=e.impact==='High'?L('High','Alto'):e.impact==='Medium'?L('Medium','Medio'):L('Holiday','Feriado');
   const title=document.createElement('span');title.className='ecTitle';title.textContent=e.title;
   const nums=document.createElement('span');nums.className='ecNums small';nums.textContent=[e.forecast&&L('Forecast ','Pronóstico ')+e.forecast,e.previous&&L('Previous ','Anterior ')+e.previous].filter(Boolean).join(' · ');
   row.append(time,cur,imp,title,nums);out.push(row);}
  box.replaceChildren(...out);
 }

 async function load(){
  try{const url=new URL(window.MMBackend.endpoint('/api/platform'));url.searchParams.set('op','calendar');
   const r=await fetch(url,{signal:AbortSignal.timeout(15000)});const j=await r.json();if(!r.ok)throw Error(j.error||'unavailable');
   events=(Array.isArray(j.events)?j.events:[]).filter(e=>Number.isFinite(e?.at)).sort((a,b)=>a.at-b.at);offset=Number.isFinite(j.serverNow)?j.serverNow-Date.now():0;failed=false;loadedAt=Date.now();
   updatedAt=j.updatedAt||Date.now();stale=!!j.stale;
  }catch{failed=true;}
  list();tick();updated();
 }

 document.addEventListener('DOMContentLoaded',()=>{
  for(const b of document.querySelectorAll('[data-ec-impact]'))b.addEventListener('click',()=>{filter.impact=b.dataset.ecImpact;document.querySelectorAll('[data-ec-impact]').forEach(x=>x.setAttribute('aria-pressed',x===b));list();tick();});
  for(const b of document.querySelectorAll('[data-ec-country]'))b.addEventListener('click',()=>{filter.country=b.dataset.ecCountry;document.querySelectorAll('[data-ec-country]').forEach(x=>x.setAttribute('aria-pressed',x===b));list();tick();});
  document.getElementById('language')?.addEventListener('change',()=>setTimeout(()=>{list();tick();updated();},0));
  load();setInterval(tick,1000);setInterval(()=>{list();if(Date.now()-loadedAt>(failed?3:15)*60000)load();},60000);
 });
})();
