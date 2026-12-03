(() => {
 let accountId=null,connectionError='';
 let signed=false,ready=false,pending='',access=null,expires=0,lastAllowed=false;
 const $=id=>document.getElementById(id),allowed=()=>signed&&!!access?.allowed&&(!expires||performance.now()<expires);
 const dialog=()=>$('loginDialog');
 function profile(){const d=$('profileDialog');if(!d.open)d.showModal();$('appMenu').open=false;}
 function open(action='',mode='register'){
  window.MMLoginMode=mode;pending=action;try{sessionStorage.setItem('mm-pending-analysis',action);}catch{}
  const target=mode==='register'?$('registerDialog'):dialog(),other=mode==='register'?dialog():$('registerDialog');
  other.close();if(!target.open)target.showModal();if(mode==='register')window.dispatchEvent(new Event('mmregister'));$(mode==='register'?'registerFeedback':'loginFeedback').textContent=connectionError||(ready?'':'Connecting secure sign-in…');$('appMenu').open=false;
 }
 function paint(){
  const active=allowed(),owner=signed&&access?.role==='owner';document.body.classList.toggle('analysisAccess',active);
  if(lastAllowed&&!active)window.MMstopAnalysis?.();lastAllowed=active;
  const seconds=expires?Math.max(0,Math.ceil((expires-performance.now())/1000)):0;
  const day=t=>new Date(t).toLocaleString([], {weekday:'long',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const st=access?.status,label=!signed?'Members only · free trial Monday–Thursday':!access?'Verifying access…':st==='profile_required'?'Complete your account':owner?'Owner · full access':st==='subscribed'?'Membership active':active&&st==='trial'?'Free trial · ends '+day(access.trialEndsAt):st==='trial_scheduled'?'Free trial starts '+day(access.trialStartsAt):st==='payment_issue'?'Payment problem · update your card':st==='expired'?'Membership ended · subscribe to continue':'Start your membership';
  $('accessStatus').textContent=label;$('profileAccess').textContent=label;
  $('accessTitle').textContent=!signed?'Explore markets. Members get the signals.':st==='trial_scheduled'?'Your free trial is booked':st==='payment_issue'?'Your payment did not go through':st==='expired'?'Your membership has ended':'Start your membership';
  $('accessDescription').textContent=!signed?'Create your account, then start your membership: free trial Monday to Thursday, then US$500/month. Card required; one trial per email.':st==='trial_scheduled'?'Signals open '+day(access.trialStartsAt)+'. Your trial ends '+day(access.trialEndsAt)+'; then US$500/month is charged unless you cancel before.':st==='payment_issue'?'Update your card in Manage subscription to restore signals.':st==='expired'?'Subscribe again for US$500/month to restore signals, alerts and the TradingView indicator.':'Free trial Monday to Thursday with your card on file, then US$500/month. Cancel before Thursday ends and you pay nothing.';
  if(signed&&!access){$('accessTitle').textContent='Checking your account';$('accessDescription').textContent='Analysis stays hidden until the server verifies access.';}
  if(access?.status==='profile_required'){$('accessTitle').textContent='Complete your account';$('accessDescription').textContent='Save your name, contact details and time zone. Your trial week uses your time zone.';}
  $('accessAction').textContent=st==='profile_required'?'Complete account':st==='payment_issue'?'Update card':signed?'Start free trial':'Create account';
  $('profileBadge').textContent=owner?'Owner':signed?'Signed in':'Guest';$('ownerAccess').hidden=!owner;
  window.dispatchEvent(new Event('mmaccess'));
 }
 window.MMAuth={setUnavailable(message){connectionError=message;ready=true;signed=false;access=null;expires=0;accountId=null;window.MMstopAnalysis?.();paint();for(const id of ['loginFeedback','registerFeedback','accountStatus'])$(id).textContent=message;},userId:()=>accountId,signedIn:allowed,hasSession:()=>signed,open,openProfile:profile,
  require(action){if(allowed())return true;if(signed){profile();return false;}open(action);return false;},
  setAccount(account){access=account.access||null;expires=access?.trialEndsAt?performance.now()+Math.max(0,access.trialEndsAt-access.serverNow):0;
   const owner=signed&&account.role==='owner';$('profileUsername').hidden=!owner;$('profileUsername').textContent=owner?'Username: '+account.username:'';
   $('billingAvailability').textContent=access?.billingReady?'Secure subscription checkout is available.':'Subscription checkout is awaiting payment-service setup. No payment can be taken yet.';paint();if(account.access?.status==='profile_required')profile();
   if(allowed()&&pending){const action=pending;pending='';try{sessionStorage.removeItem('mm-pending-analysis');}catch{}if(['monitor','analyze'].includes(action))setTimeout(()=>$('live').click(),0);}
  },
  setSession(next){connectionError='';const nextId=next?.user?.id||null;const changed=signed!==!!next||accountId!==nextId;accountId=nextId;ready=true;signed=!!next;if(changed||!signed){access=null;expires=0;}
   $('profileEmail').textContent=next?.user?.email||'Sign in to access analysis and your server archive.';$('navLogin').textContent=signed?'My profile':'Sign in / Login';$('navCreate').hidden=signed;
   if(signed){dialog()?.close();$('registerDialog').close();try{pending ||= sessionStorage.getItem('mm-pending-analysis')||'';}catch{}}else{$('profileUsername').hidden=true;window.MMstopAnalysis?.();}paint();window.dispatchEvent(new Event('mmauth'));
  }
 };
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&['live','analyzeMarket','aiAnalyze','runBacktest','trainVisual','exportHistory'].includes(b.id)&&!allowed()){e.preventDefault();e.stopImmediatePropagation();window.MMAuth.require(b.id==='live'?'monitor':b.id==='analyzeMarket'?'analyze':b.id);}},true);
 document.addEventListener('DOMContentLoaded',()=>{
  $('navLogin').onclick=()=>signed?profile():open('','login');$('navCreate').onclick=()=>open('','register');$('chooseRegister').onclick=()=>open(pending,'register');$('chooseLogin').onclick=()=>open(pending,'login');$('closeProfile').onclick=()=>$('profileDialog').close();$('closeLogin').onclick=()=>dialog().close();$('closeRegister').onclick=()=>$('registerDialog').close();$('accessAction').onclick=()=>signed?profile():open('monitor');
  document.querySelectorAll('.mainNav a').forEach(link=>link.addEventListener('click',e=>{$('appMenu').open=false;const target=document.querySelector(link.getAttribute('href'));if(target?.closest('[data-benefit]')&&!allowed()){e.preventDefault();window.MMAuth.require('research');return;}if(target?.tagName==='DETAILS')target.open=true;}));paint();setInterval(()=>{if(signed&&access?.trialEndsAt)paint();},60000);
 });
})();

