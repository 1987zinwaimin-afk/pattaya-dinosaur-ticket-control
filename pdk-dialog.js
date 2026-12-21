/* Pattaya Dinosaur Kingdom - styled dialogs (replaces native alert/confirm) + app install helper */
(function(){
  if (window.__pdkDialogReady) return;
  window.__pdkDialogReady = true;

  var LABELS = {
    en:{ok:'OK',cancel:'Cancel',confirmTitle:'Please confirm',deleteTitle:'Delete?',infoTitle:'Notice',errorTitle:'Something went wrong',del:'Delete',install:'Install app',gotIt:'Got it'},
    th:{ok:'ตกลง',cancel:'ยกเลิก',confirmTitle:'โปรดยืนยัน',deleteTitle:'ลบรายการ?',infoTitle:'แจ้งเตือน',errorTitle:'เกิดข้อผิดพลาด',del:'ลบ',install:'ติดตั้งแอป',gotIt:'เข้าใจแล้ว'},
    my:{ok:'အိုကေ',cancel:'မလုပ်တော့ပါ',confirmTitle:'အတည်ပြုပါ',deleteTitle:'ဖျက်မလား?',infoTitle:'အသိပေးချက်',errorTitle:'အမှားတစ်ခု ဖြစ်သွားပါတယ်',del:'ဖျက်မည်',install:'App ထည့်သွင်းမည်',gotIt:'နားလည်ပါပြီ'}
  };
  function L(){
    var l='en';
    try{l=localStorage.getItem('tctl-lang')||localStorage.getItem('pdk-lang')||'en';}catch(e){}
    return LABELS[l]||LABELS.en;
  }
  var DANGER=/delete|remove|clear|permanent|unsend|leave|reset|ဖျက်|ဖယ်|ရှင်း|ลบ|ล้าง/i;
  var ERROR=/fail|error|invalid|cannot|can't|could not|unable|denied|not allowed|not found|expired|မအောင်မြင်|မရ|မှားယွင်း|ผิดพลาด|ไม่สำเร็จ/i;

  var css=document.createElement('style');
  css.id='pdk-dialog-style';
  css.textContent=
  '#pdkDlgRoot{position:fixed;inset:0;z-index:2147483600;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(2,9,20,.72);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);font-family:inherit}'+
  '#pdkDlgRoot.open{display:flex;animation:pdkDlgFade .18s ease-out}'+
  '@keyframes pdkDlgFade{from{opacity:0}to{opacity:1}}'+
  '@keyframes pdkDlgPop{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}'+
  '#pdkDlgCard{width:min(100%,340px);box-sizing:border-box;padding:22px 18px 16px;border-radius:20px;background:#0c2540;border:1px solid #2b5276;color:#eef4fb;box-shadow:0 20px 60px rgba(0,0,0,.55);animation:pdkDlgPop .22s cubic-bezier(.2,.9,.3,1.2)}'+
  '#pdkDlgIcon{width:46px;height:46px;border-radius:50%;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;font-size:23px;font-weight:700;background:#16406a;color:#8cc8ff}'+
  '#pdkDlgCard.danger #pdkDlgIcon{background:#4a1f2a;color:#ff8a8a}'+
  '#pdkDlgCard.error #pdkDlgIcon{background:#4a3a14;color:#ffd778}'+
  '#pdkDlgTitle{margin:0 0 8px;text-align:center;font-size:18px;line-height:1.3;font-weight:700;color:#fff}'+
  '#pdkDlgMsg{margin:0 0 18px;text-align:center;font-size:14px;line-height:1.55;color:#c9d8e8;white-space:pre-wrap;word-break:break-word;max-height:42vh;overflow:auto}'+
  '#pdkDlgBtns{display:flex;gap:10px}'+
  '#pdkDlgBtns button{flex:1;min-height:46px;border-radius:13px;border:1px solid #35607f;background:#12304d;color:#eef4fb;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;transition:transform .08s,filter .15s}'+
  '#pdkDlgBtns button:active{transform:scale(.97)}'+
  '#pdkDlgBtns button:focus-visible{outline:2px solid #ffd778;outline-offset:2px}'+
  '#pdkDlgBtns button.primary{background:linear-gradient(135deg,#ffe39b,#dba43a)!important;border-color:#dba43a!important;color:#102039!important}'+
  '#pdkDlgCard.danger #pdkDlgBtns button.primary{background:linear-gradient(135deg,#ff8c8c,#d94a4a)!important;border-color:#d94a4a!important;color:#fff!important}'+
  '@media (prefers-reduced-motion:reduce){#pdkDlgRoot.open,#pdkDlgCard{animation:none}}';
  document.head.appendChild(css);

  var root=document.createElement('div');
  root.id='pdkDlgRoot';
  root.setAttribute('role','alertdialog');
  root.setAttribute('aria-modal','true');
  root.innerHTML='<div id="pdkDlgCard"><div id="pdkDlgIcon" aria-hidden="true"></div><h2 id="pdkDlgTitle"></h2><p id="pdkDlgMsg"></p><div id="pdkDlgBtns"></div></div>';
  function mount(){ if(!root.parentNode)(document.body||document.documentElement).appendChild(root); }
  if(document.body)mount(); else document.addEventListener('DOMContentLoaded',mount);

  var queue=[], busy=false;
  function next(){
    if(busy||!queue.length)return;
    busy=true; mount();
    var job=queue.shift(), card=root.firstChild;
    card.className=job.tone;
    card.querySelector('#pdkDlgIcon').textContent=job.tone==='danger'?'!':job.tone==='error'?'!':'i';
    card.querySelector('#pdkDlgTitle').textContent=job.title;
    card.querySelector('#pdkDlgMsg').textContent=job.message;
    var btns=card.querySelector('#pdkDlgBtns'); btns.innerHTML='';
    var prevFocus=document.activeElement;
    function finish(v){
      root.classList.remove('open');
      document.removeEventListener('keydown',onKey,true);
      root.removeEventListener('click',onBackdrop);
      busy=false;
      try{ if(prevFocus&&prevFocus.focus)prevFocus.focus(); }catch(e){}
      job.resolve(v);
      next();
    }
    function onKey(e){
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(job.buttons.length>1?false:true);}
    }
    function onBackdrop(e){ if(e.target===root)finish(job.buttons.length>1?false:true); }
    var primaryEl=null,cancelEl=null;
    job.buttons.forEach(function(b){
      var el=document.createElement('button'); el.type='button'; el.textContent=b.label;
      if(b.primary){el.className='primary';primaryEl=el;} else cancelEl=el;
      el.addEventListener('click',function(){finish(b.value);});
      btns.appendChild(el);
    });
    document.addEventListener('keydown',onKey,true);
    root.addEventListener('click',onBackdrop);
    root.classList.add('open');
    setTimeout(function(){ var f=(job.tone==='danger'&&cancelEl)?cancelEl:primaryEl; if(f)f.focus(); },30);
  }
  function enqueue(job){ return new Promise(function(resolve){ job.resolve=resolve; queue.push(job); next(); }); }

  window.pdkConfirm=function(message,opts){
    opts=opts||{}; var t=L(), msg=String(message==null?'':message);
    var danger=opts.danger!=null?opts.danger:DANGER.test(msg);
    return enqueue({
      tone:danger?'danger':'info',
      title:opts.title||(danger?t.deleteTitle:t.confirmTitle),
      message:msg,
      buttons:[{label:opts.cancelText||t.cancel,value:false},{label:opts.okText||(danger?t.del:t.ok),value:true,primary:true}]
    });
  };
  window.pdkAlert=function(message,opts){
    opts=opts||{}; var t=L(), msg=String(message==null?'':message);
    var err=opts.error!=null?opts.error:ERROR.test(msg);
    return enqueue({
      tone:err?'error':'info',
      title:opts.title||(err?t.errorTitle:t.infoTitle),
      message:msg,
      buttons:[{label:opts.okText||t.ok,value:true,primary:true}]
    });
  };
  window.alert=function(m){ window.pdkAlert(m); };

  /* ---------- App install helper (Android one-tap, iOS share sheet + guide) ---------- */
  window.pdkIsStandalone=function(){
    return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||window.navigator.standalone===true;
  };
  function isApple(){ return /iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1); }
  var GUIDE={
    en:{ios:'1. Open this page in Safari.\n2. Tap the Share button (square with an arrow).\n3. Choose "Add to Home Screen", then tap Add.',android:'1. Open the browser menu (three dots).\n2. Choose "Install app" or "Add to Home screen".\n3. Tap Install.',done:'The app is already installed on this phone.'},
    th:{ios:'1. เปิดหน้านี้ใน Safari\n2. แตะปุ่มแชร์ (สี่เหลี่ยมมีลูกศร)\n3. เลือก "เพิ่มไปยังหน้าจอโฮม" แล้วแตะเพิ่ม',android:'1. เปิดเมนูของเบราว์เซอร์ (จุดสามจุด)\n2. เลือก "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"\n3. แตะติดตั้ง',done:'ติดตั้งแอปบนโทรศัพท์เครื่องนี้แล้ว'},
    my:{ios:'၁။ ဒီစာမျက်နှာကို Safari မှာ ဖွင့်ပါ။\n၂။ Share ခလုတ် (မြှားပါတဲ့ လေးထောင့်ကွက်) ကို နှိပ်ပါ။\n၃။ "Add to Home Screen" ကို ရွေးပြီး Add နှိပ်ပါ။',android:'၁။ Browser မီနူး (အစက်သုံးစက်) ကို ဖွင့်ပါ။\n၂။ "Install app" သို့မဟုတ် "Add to Home screen" ကို ရွေးပါ။\n၃။ Install ကို နှိပ်ပါ။',done:'ဒီဖုန်းမှာ App ထည့်သွင်းပြီးသားပါ။'}
  };
  function lang(){ var l='en'; try{l=localStorage.getItem('tctl-lang')||'en';}catch(e){} return GUIDE[l]?l:'en'; }
  window.pdkInstallApp=async function(){
    var t=L(), g=GUIDE[lang()];
    if(window.pdkIsStandalone()){ await window.pdkAlert(g.done,{title:t.install,error:false}); return; }
    try{ if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(function(){}); }catch(e){}
    var evt=window.__pdkInstallEvt;
    if(evt){
      try{ evt.prompt(); await evt.userChoice; }catch(e){}
      window.__pdkInstallEvt=null; return;
    }
    if(isApple()){
      window.pdkAlert(g.ios,{title:t.install,error:false,okText:t.gotIt});
      try{ if(navigator.share)await navigator.share({title:document.title,url:location.href.split('#')[0]}); }catch(e){}
      return;
    }
    await window.pdkAlert(g.android,{title:t.install,error:false,okText:t.gotIt});
  };
  window.addEventListener('appinstalled',function(){
    window.__pdkInstallEvt=null;
    document.querySelectorAll('[data-pdk-install]').forEach(function(b){b.hidden=true;});
  });
})();
