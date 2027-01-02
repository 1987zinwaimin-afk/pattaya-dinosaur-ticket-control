/* Customer Visits on Owner and Staff: form first, right next group number,
   show what was just saved, "nothing found", and jump to other pending dates. */
(function(){
  'use strict';
  const FORMS=[
    {form:'visitSingleForm',date:'visitEntryDate',count:'visitPeopleCount',filter:'visitDateFilter',next:'visitNextGroup',history:'visitHistory',search:'visitSearch',type:'visitTypeFilter',card:'[data-visit-card]',tab:'[data-visit-status-page="pending"]',load:()=>loadCustomerVisits()},
    {form:'staffCvForm',date:'staffCvDate',count:'staffCvCount',filter:'staffCvFilter',next:'staffCvNext',history:'staffCvHistory',search:'staffCvSearch',type:'staffCvTypeFilter',card:'[data-staff-cv-card]',tab:'[data-staff-cv-view="pending"]',load:()=>loadStaffCustomerVisits()}
  ];
  const $=id=>document.getElementById(id);
  const current=()=>FORMS.find(c=>$(c.form));
  const L=(en,th,my)=>{const l=typeof lang!=='undefined'?lang:'en';return l==='th'?th:l==='my'?my:en};
  let next={date:'',no:0},asked='',saving=null,timer=0;

  function showDay(c,day){
    const filter=$(c.filter);if(!filter||!day)return;
    const search=$(c.search),type=$(c.type);if(search)search.value='';if(type)type.value='all';
    filter.value=day;
    const tab=$(c.history)?.querySelector(c.tab);
    if(tab)tab.click();else c.load();
  }

  /* The database numbers groups per entry date, not per the date being viewed. */
  async function askNext(c){
    const day=$(c.date)?.value;if(!day||typeof sb==='undefined'||!sb)return;
    asked=day;
    try{
      const {data,error}=await sb.from('customer_visit_logs').select('group_number').eq('visit_date',day).order('group_number',{ascending:false}).limit(1);
      if(error)throw error;
      if($(c.date)?.value!==day)return;
      next={date:day,no:Math.max(0,...(data||[]).map(r=>Number(r.group_number)||0))+1};
      paintNext(c);
    }catch(e){console.warn('Next group number unavailable',e?.message||e)}
  }
  function paintNext(c){
    const el=$(c.next);
    if(el&&next.no&&$(c.date)?.value===next.date&&el.textContent!==String(next.no))el.textContent=String(next.no);
  }

  function noMatch(c){
    const host=$(c.history);if(!host)return;
    const cards=[...host.querySelectorAll(c.card)],none=cards.length>0&&cards.every(x=>x.style.display==='none');
    let note=host.querySelector('[data-cv-nomatch]');
    if(!none){note?.remove();return}
    const text='🔍 '+L('No matching group','ไม่พบกลุ่มที่ค้นหา','ရှာမတွေ့ပါ');
    if(!note){note=document.createElement('p');note.className='subtle';note.setAttribute('data-cv-nomatch','');note.setAttribute('data-no-translate','');note.style.cssText='text-align:center;padding:14px 0';host.append(note)}
    if(note.textContent!==text)note.textContent=text;
  }

  function linkOtherDates(c){
    const warn=$(c.history)?.querySelector('[data-pending-summary]>div');
    if(!warn||warn.dataset.cvLink)return;
    const m=warn.textContent.match(/(\d{2})\/(\d{2})\/(\d{4})/);if(!m)return;
    warn.dataset.cvLink=m[3]+'-'+m[2]+'-'+m[1];
    warn.setAttribute('role','button');warn.tabIndex=0;
    warn.style.cssText+=';cursor:pointer;margin-top:4px;padding:8px 10px;border:1px solid #ffb020;border-radius:10px;font-weight:700';
    warn.append(' ›');
  }

  function update(){
    const c=current();if(!c)return;
    const form=$(c.form),stats=form.previousElementSibling;
    if(stats?.classList.contains('cards')){stats.classList.add('pdk-cv-stats');form.after(stats)}
    if(saving&&saving.c===c&&$(c.count)?.value===''){
      const day=saving.day;saving=null;next={date:'',no:0};asked='';
      if($(c.filter)?.value!==day||!$(c.history)?.querySelector(c.tab+'.gold'))showDay(c,day);
    }
    noMatch(c);linkOtherDates(c);
    if($(c.date)?.value!==asked)askNext(c);else paintNext(c);
  }
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(update,60)};

  document.addEventListener('submit',e=>{const c=FORMS.find(x=>e.target.id===x.form);if(c)saving={c,day:$(c.date)?.value||''}},true);
  document.addEventListener('input',schedule);
  document.addEventListener('change',schedule);
  const jump=e=>{const warn=e.target.closest?.('[data-cv-link]'),c=current();if(warn&&c){e.preventDefault();showDay(c,warn.dataset.cvLink)}};
  document.addEventListener('click',jump);
  document.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')jump(e)});
  /* A reloaded list may hold new groups: ask for the next number again. */
  new MutationObserver(records=>{
    const c=current();if(!c)return;
    const host=$(c.history);
    if(host&&records.some(r=>r.target===host&&[...r.addedNodes].some(n=>n.nodeType===1&&!n.hasAttribute('data-cv-nomatch'))))asked='';
    schedule();
  }).observe(document.documentElement,{childList:true,subtree:true});
})();
