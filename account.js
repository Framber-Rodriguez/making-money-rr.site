// Making Money · accounts: sign-in, registration, profile and subscription.
import {emailCredentials} from './account-auth.mjs?v=2';
const el=id=>document.getElementById(id);
let config=null,auth=null,session=null,accountRole='member';
const status=(id,text)=>{const node=el(id);if(!node)return;node.textContent=text;if(id==='registerFeedback'&&text){node.scrollIntoView({block:'center',behavior:'smooth'});node.focus({preventScroll:true});}};

async function call(op,body,method='POST'){
 const url=new URL(window.MMBackend.endpoint('/api/platform'));url.searchParams.set('op',op);
 if(method==='GET'&&body)Object.entries(body).forEach(([k,v])=>url.searchParams.set(k,v));
 const response=await fetch(url,{method,headers:{...(body&&method==='POST'?{'Content-Type':'application/json'}:{}),...(session?{Authorization:'Bearer '+session.access_token}:{})},...(body&&method==='POST'?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(op==='config'?15000:65000)});
 const raw=await response.text();let data;
 try{data=JSON.parse(raw);}catch{throw Error('The sign-in service is temporarily unavailable. Please retry shortly.');}
 if(!response.ok){const error=Error(data.error||'Service unavailable.');error.status=response.status;throw error;}
 return data;
}
window.MMCall=call;
window.MMAuthHeaders=()=>session?{Authorization:'Bearer '+session.access_token}:{};

function paintProfile(account){
 const p=account.profile||{};el('profileFormTitle').textContent=p.complete?'Account details':'Complete your account';
 if(!el('profileForm').contains(document.activeElement)){el('firstName').value=p.first_name||'';el('lastName').value=p.last_name||'';el('alertEmail').value=p.alert_email||account.email||'';el('profileTimezone').value=p.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}
}
function updateControls(){
 const signed=!!session;el('profileForm').hidden=!signed;el('loginForm').hidden=signed||!config?.auth;el('logout').hidden=!signed;
 el('checkBilling').hidden=!(signed&&accountRole==='owner');el('subscribePlan').hidden=el('managePlan').hidden=accountRole==='owner';
 el('subscribePlan').disabled=el('managePlan').disabled=!(signed&&config?.billing);
}
async function refreshAccount(){
 const identity=session?.user?.id;if(!identity){accountRole='member';return;}
 try{const a=await call('account',null,'GET');if(session?.user?.id!==identity)return;accountRole=a.role||'member';window.MMAccount=a;paintProfile(a);window.MMAuth.setAccount(a);updateControls();status('accountStatus',a.email+' · '+(a.role==='owner'?'Owner access':('Plan: '+a.status)));}
 catch(e){if(session?.user?.id===identity){accountRole='member';status('accountStatus','Signed in. Account access could not be verified: '+e.message);}}
}

async function sendLogin(form,input,feedback){
 const button=form.querySelector('button[type="submit"]');button.disabled=true;
 try{
  if(!auth)throw Error('Secure sign-in is not ready. Please try again shortly.');
  const value=input.value.trim();
  if(form.id!=='registerForm'&&!value.includes('@')){const r=await call('owner-login',{username:value});status(feedback,r.message);return;}
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Enter a valid email address or your assigned username.');
  const registering=form.id==='registerForm';
  const fields=registering?{first_name:el('registerFirstName').value,last_name:el('registerLastName').value,alert_email:el('registerAlertEmail').value,timezone:el('registerTimezone').value}:null;
  const credentials=emailCredentials(value,fields,location.origin+location.pathname);
  if(registering){const r=await call('register',{email:credentials.email,profile:credentials.options.data.making_money_profile,captchaToken:window.MMRegisterCaptcha?.token()||''});status(feedback,r.message);return;}
  const {error}=await auth.auth.signInWithOtp(credentials);
  if(error){const code=error.code||'';throw Error(code==='over_email_send_rate_limit'||error.status===429?'Too many email requests. Wait a few minutes before requesting a fresh link.':code==='email_address_not_authorized'?'Email delivery is restricted by the authentication provider. The owner must configure production email delivery.':code==='otp_disabled'||code==='user_not_found'?'Use Create account first if this email is not registered.':'Could not send the secure link ('+(code||error.status||'email service')+'). Check your email or retry in a minute.');}
  status(feedback,'Check your inbox and spam folder. Open the newest sign-in link once to enter your account.');
 }catch(e){status(feedback,e.message);}
 finally{button.disabled=false;if(form.id==='registerForm')window.MMRegisterCaptcha?.reset();}
}

function bind(){
 el('registerForm').addEventListener('submit',e=>{e.preventDefault();sendLogin(e.currentTarget,el('registerEmail'),'registerFeedback');});
 el('loginForm').addEventListener('submit',e=>{e.preventDefault();sendLogin(e.currentTarget,el('accountEmail'),'accountStatus');});
 el('modalLoginForm').addEventListener('submit',e=>{e.preventDefault();sendLogin(e.currentTarget,el('modalEmail'),'loginFeedback');});
 const zones=Intl.supportedValuesOf?Intl.supportedValuesOf('timeZone'):['UTC'],localZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
 for(const id of ['profileTimezone','registerTimezone']){el(id).replaceChildren(...[...new Set(['UTC',localZone,...zones])].map(zone=>{const o=document.createElement('option');o.value=o.textContent=zone;return o;}));el(id).value=localZone;}
 el('profileForm').addEventListener('submit',async e=>{e.preventDefault();const button=el('saveProfile');button.disabled=true;status('profileFeedback','Saving…');
  try{await call('profile',{first_name:el('firstName').value,last_name:el('lastName').value,alert_email:el('alertEmail').value,timezone:el('profileTimezone').value});await refreshAccount();status('profileFeedback','Account details saved.');}
  catch(err){status('profileFeedback',err.message);}finally{button.disabled=false;}});
 el('logout').onclick=async()=>{await auth?.auth.signOut();session=null;accountRole='member';window.MMAuth.setSession(null);updateControls();status('accountStatus','Signed out.');};
 for(const [id,op] of [['subscribePlan','checkout'],['managePlan','portal']])el(id).addEventListener('click',async()=>{
  if(!session){window.MMAuth.open();return;}el(id).disabled=true;status('billingFeedback',op==='checkout'?'Opening Stripe… add your card; nothing is charged until your trial ends.':'Opening secure billing…');
  try{const r=await call(op,{}),url=new URL(r.url);if(url.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(url.hostname))throw Error('Invalid billing destination.');window.location.assign(url.href);}
  catch(e){status('billingFeedback',e.message);}finally{updateControls();}});
 {const b=new URLSearchParams(location.search).get('billing');if(b==='complete')status('billingFeedback','Card saved in Stripe. Your free trial is booked: signals open Monday and the first US$500 charge is after Thursday. You can cancel before then in Manage subscription.');else if(b==='cancelled')status('billingFeedback','Checkout cancelled. Nothing was charged.');}
 el('checkBilling').onclick=async()=>{el('checkBilling').disabled=true;status('billingFeedback','Checking production payment setup…');try{const r=await call('billing-status',null,'GET');status('billingFeedback',r.message);}catch(e){status('billingFeedback',e.message);}finally{el('checkBilling').disabled=false;}};
 setInterval(()=>{if(session)refreshAccount();},60000);window.addEventListener('focus',()=>{if(session)refreshAccount();});
}

async function boot(){
 bind();
 try{
  config=await call('config',null,'GET');window.MMConfig=config;
  status('billingAvailability',config.billing?'Sign in to access secure subscription checkout.':'Subscription checkout is awaiting payment-service setup. No payment can be taken yet.');
  status('accountStatus',config.auth?'Sign in to use the signal desk.':'Accounts are awaiting service setup.');
  if(config.auth){
   const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2.57.4');
   auth=createClient(config.public.supabaseUrl,config.public.supabaseKey);
   const {data,error:sessionError}=await auth.auth.getSession();session=data.session;
   if(sessionError){window.MMAuth.open('','login');status('loginFeedback','This sign-in link is invalid or expired. Request a new one.');}
   auth.auth.onAuthStateChange((_event,next)=>{session=next;if(!next)accountRole='member';window.MMAuth.setSession(next);updateControls();status('accountStatus',session?'Signed in: '+session.user.email:'Signed out.');if(next)setTimeout(refreshAccount,0);});
  }
  window.MMAuth.setSession(session);if(session)await refreshAccount();updateControls();
 }catch(e){window.MMAuth.setUnavailable('Secure sign-in could not connect: '+e.message);updateControls();}
}
boot();
