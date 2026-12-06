/* Making Money · service worker: shows phone alerts sent by the server, even with the page closed. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
 let d={};try{d=e.data?e.data.json():{};}catch{d={title:'Making Money',body:e.data?.text()||''};}
 const url=new URL(d.kind==='econ'?'./#econCalendar':'./?market='+encodeURIComponent(d.symbol||'')+'&tf='+encodeURIComponent(d.minutes||'')+'#signalDesk',self.registration.scope).href;
 e.waitUntil(self.registration.showNotification(d.title||'Making Money signal',{body:d.body||'',tag:d.tag||'mm-signal',renotify:true,icon:'icon-192.png',badge:'icon-192.png',data:{url}}));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();const url=e.notification.data?.url||self.registration.scope;
 e.waitUntil((async()=>{const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const c of all){if(c.url.startsWith(self.registration.scope)&&'focus' in c){await c.navigate?.(url).catch(()=>{});return c.focus();}}
  return self.clients.openWindow(url);})());
});
