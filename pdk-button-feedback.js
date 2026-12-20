/* PDK Save Button Feedback — callers signal only confirmed outcomes. */
(function(){
  'use strict';
  const timers=new WeakMap();
  function start(button,label){
    if(!button||button.dataset.pdkBusy==='1')return false;
    const timer=timers.get(button);if(timer)clearTimeout(timer);
    button.dataset.pdkBusy='1';
    button.dataset.pdkOriginalText=button.textContent;
    button.dataset.pdkOriginalDisabled=button.disabled?'1':'0';
    button.dataset.pdkState='loading';
    button.setAttribute('aria-busy','true');
    button.disabled=true;
    if(label)button.textContent=label;
    return true;
  }
  function finish(button){
    if(!button||button.dataset.pdkBusy!=='1')return;
    const timer=timers.get(button);if(timer)clearTimeout(timer);timers.delete(button);
    button.textContent=button.dataset.pdkOriginalText||button.textContent;
    button.disabled=button.dataset.pdkOriginalDisabled==='1';
    button.removeAttribute('aria-busy');
    delete button.dataset.pdkBusy;delete button.dataset.pdkState;
    delete button.dataset.pdkOriginalText;delete button.dataset.pdkOriginalDisabled;
  }
  function success(button,label){
    if(!button||button.dataset.pdkBusy!=='1')return;
    button.dataset.pdkState='success';
    button.removeAttribute('aria-busy');
    button.textContent=label||'✓ Saved';
    timers.set(button,setTimeout(()=>finish(button),1300));
  }
  async function run(button,task,labels){
    labels=labels||{};
    if(!start(button,labels.loading||'Preparing…'))return false;
    try{
      const result=await task();
      if(result===false){finish(button);return false;}
      success(button,labels.success||'✓ Done');
      return true;
    }catch(error){finish(button);throw error;}
  }
  window.PDKButtonFeedback={start,success,finish,run};
})();