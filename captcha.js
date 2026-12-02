// hCaptcha for new-account registration only. Public site key.
(() => {
 const SITE_KEY='6126b578-0202-436e-9f30-d0c25c7209d8';
 let token='',widget,ready=false;
 window.MMRegisterCaptcha={token:()=>token,reset:()=>{token='';if(widget!==undefined)window.hcaptcha?.reset(widget);}};
 function render(){const dialog=document.getElementById('registerDialog');if(widget!==undefined||!ready||!window.hcaptcha||!dialog?.open)return;
  widget=window.hcaptcha.render(document.getElementById('registerChallenge'),{sitekey:SITE_KEY,callback:v=>{token=v;},'expired-callback':()=>{token='';},'error-callback':()=>{token='';}});}
 window.addEventListener('mmregister',render);
 window.MMCaptchaReady=()=>{ready=true;render();};
 const script=document.createElement('script');script.src='https://js.hcaptcha.com/1/api.js?render=explicit&onload=MMCaptchaReady';script.async=true;document.head.appendChild(script);
})();
