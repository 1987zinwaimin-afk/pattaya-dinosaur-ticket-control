/* Customer Visits, used all day on Owner and Staff:
   - the entry date and time follow the clock until somebody changes them by hand;
   - the list updates when another phone checks a group in or out. */
(function(){
  'use strict';
  const FORMS=[
    {form:'visitSingleForm',date:'visitEntryDate',time:'visitEntryTime',now:'visitUseNow',count:'visitPeopleCount',filter:'visitDateFilter',load:()=>loadCustomerVisits()},
    {form:'staffCvForm',date:'staffCvDate',time:'staffCvTime',now:'staffCvNow',count:'staffCvCount',filter:'staffCvFilter',load:()=>loadStaffCustomerVisits()}
  ];
  const $=id=>document.getElementById(id);
  const bkk=()=>{const now=new Date();return {
    date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(now),
    time:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now)}};
  const current=()=>FORMS.find(c=>$(c.form));

  function follow(c){
    const form=$(c.form),date=$(c.date),time=$(c.time);if(!form||!date||!time)return;
    const now=bkk();
    /* A finished save empties the people box: go back to following the clock. */
    if(form.dataset.cvSubmitted&&$(c.count)?.value===''){delete form.dataset.cvManual;delete form.dataset.cvSubmitted}
    /* Past midnight, a list that was showing "today" moves to the new day. */
    const filter=$(c.filter);
    if(form.dataset.cvDay&&form.dataset.cvDay!==now.date&&filter&&filter.value===form.dataset.cvDay){filter.value=now.date;c.load()}
    if(form.dataset.cvDay!==now.date)form.dataset.cvDay=now.date;
    if(form.dataset.cvManual||document.activeElement===date||document.activeElement===time)return;
    if(date.value!==now.date)date.value=now.date;
    if(time.value!==now.time)time.value=now.time;
  }
  const tick=()=>{const c=current();if(c)follow(c)};

  const manual=e=>{if(!e.isTrusted)return;const c=FORMS.find(x=>e.target.id===x.date||e.target.id===x.time);if(c&&$(c.form))$(c.form).dataset.cvManual='1'};
  document.addEventListener('input',manual,true);
  document.addEventListener('change',manual,true);
  document.addEventListener('click',e=>{
    const c=FORMS.find(x=>e.target.closest?.('#'+x.now));if(!c||!$(c.form))return;
    delete $(c.form).dataset.cvManual;
    setTimeout(()=>follow(c),0); /* after the page's own handler */
  },true);
  /* Capture phase: runs before the page reads the fields. */
  document.addEventListener('submit',e=>{
    const c=FORMS.find(x=>e.target.id===x.form);if(!c)return;
    follow(c);e.target.dataset.cvSubmitted='1';
  },true);

  /* Fill the right time as soon as the form appears (a saved draft may hold an old one). */
  new MutationObserver(()=>{const c=current();if(c&&!$(c.form).dataset.cvDay)follow(c)}).observe(document.documentElement,{childList:true,subtree:true});
  setInterval(tick,5000);

  let timer=null,channel=null;
  const reload=()=>{clearTimeout(timer);timer=setTimeout(()=>{const c=current();if(c)c.load()},600)};
  function listen(){
    if(channel||typeof sb==='undefined'||!sb?.channel||typeof currentUser==='undefined'||!currentUser)return;
    channel=sb.channel('customer-visits-live-'+currentUser.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'customer_visit_logs'},reload)
      .subscribe();
  }
  setInterval(listen,3000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){tick();reload()}});
})();
