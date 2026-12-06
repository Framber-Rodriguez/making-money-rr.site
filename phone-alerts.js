/* Making Money · phone alerts
 * Lets a signed-in user choose markets and timeframes. The server scans every minute
 * and sends a push notification when the active strategy gives a BUY/SELL, even with
 * this page closed. iPhone: works after "Add to Home Screen" (iOS 16.4+). */
(() => {
 const $=id=>document.getElementById(id),TFS=[[1,'1 min'],[5,'5 min'],[15,'15 min'],[30,'30 min'],[60,'1 hour']];
 const supported=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
 const say=t=>{$('pushFeedback').textContent=t;};
 const keyBytes=k=>{const s=atob(k.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((k.length+3)%4));return Uint8Array.from(s,c=>c.charCodeAt(0));};
 const tfMinutes={'1 minute':1,'5 minutes':5,'15 minutes':15,'30 minutes':30,'1 hour':60};

 function build(){
  const box=$('pushMarkets');box.replaceChildren(...window.MMLiveFeed.MARKETS.map(m=>{const l=document.createElement('label');l.className='checkChip';l.innerHTML='<input type="checkbox">';l.firstChild.value=m.id;l.append(' '+m.name.split(' · ')[0]);return l;}));
  const tf=$('pushTimeframes');tf.replaceChildren(...TFS.map(([v,t])=>{const l=document.createElement('label');l.className='checkChip';l.innerHTML='<input type="checkbox">';l.firstChild.value=v;l.append(' '+t);return l;}));
 }
 const checked=id=>[...$(id).querySelectorAll('input:checked')].map(i=>i.value);
 const setChecked=(id,vals)=>{const set=new Set(vals.map(String));for(const i of $(id).querySelectorAll('input'))i.checked=set.has(i.value);};
 async function registration(){return navigator.serviceWorker.register('sw.js',{scope:'./'});}
 async function currentSub(){if(!supported())return null;const r=await navigator.serviceWorker.getRegistration('./');return r?await r.pushManager.getSubscription():null;}

 async function open(){
  const d=$('pushDialog');if(!d.open)d.showModal();$('appMenu').open=false;say('');
  setChecked('pushMarkets',[$('pair').value]);setChecked('pushTimeframes',[tfMinutes[$('tf').value]||5]);
  $('pushIos').hidden=!(isIOS()&&!standalone());
  if(!supported()){say(isIOS()?'On iPhone, add this page to your Home Screen first (see below).':'This browser cannot receive notifications. Use Chrome, Edge, Firefox or Safari.');return;}
  const sub=await currentSub().catch(()=>null);
  if(sub&&window.MMCall&&window.MMAuthHeaders?.().Authorization){try{const s=await window.MMCall('signal-push-status',{endpoint:sub.endpoint},'GET');if(s.enabled){setChecked('pushMarkets',s.symbols);setChecked('pushTimeframes',s.intervals);setNews(s.econ);say('Alerts are ON for this device.');}}catch{}}
 }

 const news=()=>document.querySelector('input[name=pushNews]:checked')?.value||null;
 const setNews=v=>{for(const r of document.querySelectorAll('input[name=pushNews]'))r.checked=(r.value||null)===(v||null);};
 async function save(){
  const btn=$('pushSave');btn.disabled=true;
  try{
   if(!window.MMAuthHeaders?.().Authorization){say('Sign in first.');window.MMAuth?.open?.();return;}
   if(!supported())throw Error(isIOS()?'Add this page to your Home Screen, open it from there and try again.':'This browser cannot receive notifications.');
   const key=window.MMConfig?.public?.vapidKey;if(!key||!window.MMConfig?.signalPush)throw Error('Phone alerts are not available on the server yet.');
   const symbols=checked('pushMarkets'),intervals=checked('pushTimeframes').map(Number);
   const econ=news(),signals=symbols.length>0&&intervals.length>0;
   if(!signals&&!econ)throw Error('Choose at least one market and one timeframe, or turn on news warnings.');
   if(!signals&&(symbols.length||intervals.length))throw Error('For BUY/SELL alerts choose at least one market and one timeframe (or untick them to get only news warnings).');
   if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted')throw Error('Notifications are blocked. Allow them for this site in your browser or phone settings.');
   say('Connecting this device…');
   const reg=await registration();await navigator.serviceWorker.ready;
   let sub=await reg.pushManager.getSubscription();
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(key)});
   const r=await window.MMCall('signal-push',{subscription:sub.toJSON(),symbols:signals?symbols:[],intervals:signals?intervals:[],econ});
   say(!r.enabled?'Alerts are OFF.':'Alerts are ON'+(signals?': '+symbols.length+' market(s) × '+intervals.length+' timeframe(s) for BUY/SELL':'')+(econ?(signals?', plus':':')+' a warning 30 min before '+(econ==='USD'?'high-impact US news':'high-impact news in any currency'):'')+'. They arrive even with this page closed.');
  }catch(e){say(e.message||'Could not turn on alerts.');}
  finally{btn.disabled=false;}
 }
 async function off(){
  try{const sub=await currentSub();if(sub&&window.MMCall)await window.MMCall('signal-push',{subscription:sub.toJSON(),symbols:[],intervals:[],enabled:false});await sub?.unsubscribe();say('Alerts are OFF for this device.');}
  catch(e){say(e.message||'Could not turn off alerts.');}
 }

 document.addEventListener('DOMContentLoaded',()=>{
  if(!$('pushDialog'))return;build();
  for(const b of document.querySelectorAll('[data-open-push]'))b.addEventListener('click',open);
  $('closePush').onclick=()=>$('pushDialog').close();$('pushSave').onclick=save;$('pushOff').onclick=off;
  // Opening a notification: jump to its market and timeframe.
  const q=new URLSearchParams(location.search),m=q.get('market'),tf=Number(q.get('tf'));
  if(m&&window.MMLiveFeed.byId(m)){$('pair').value=m;const label=Object.keys(tfMinutes).find(k=>tfMinutes[k]===tf);if(label)$('tf').value=label;$('pair').dispatchEvent(new Event('change'));}
 });
})();
