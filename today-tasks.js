/* "Today's tasks" card on the dashboard. Status is what was done on this phone today. */
(function(){
  'use strict';
  const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date());
  const KEY=kind=>'pdk-done:'+kind+':';
  window.pdkMarkDone=(kind,d)=>{try{localStorage.setItem(KEY(kind)+(d||day()),'1')}catch(e){}};
  window.pdkIsDone=(kind,d)=>{try{return localStorage.getItem(KEY(kind)+(d||day()))==='1'}catch(e){return false}};
  const css=`
.pdk-today{margin:0 0 14px;border:1px solid rgba(244,202,112,.35);border-radius:16px;padding:12px}
.pdk-today h3{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 8px;font-size:16px;color:#f4ca70}
.pdk-today button{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;margin-top:8px;text-align:left}
.pdk-today button b{flex:1;font-size:14px}
.pdk-today button small{font-size:12px;opacity:.85}
.pdk-today button.done{opacity:.72}
body.theme-light .pdk-today h3{color:#80520b}`;
  /* items: [{key,icon,label,done,open}] */
  window.pdkTodayCard=function(root,lang,items){
    if(!root||!items.length)return;
    const t=(en,th,my)=>lang==='th'?th:lang==='my'?my:en;
    if(!document.getElementById('pdkTodayStyle')){const s=document.createElement('style');s.id='pdkTodayStyle';s.textContent=css;document.head.append(s)}
    root.querySelector('.pdk-today')?.remove();
    const box=document.createElement('section');box.className='pdk-today panel';box.setAttribute('data-no-translate','');
    const head=document.createElement('h3'),title=document.createElement('span'),count=document.createElement('span');
    title.textContent=t("Today's tasks",'งานวันนี้','ဒီနေ့ လုပ်စရာ');count.textContent=items.filter(i=>i.done).length+'/'+items.length;
    head.append(title,count);box.append(head);
    items.forEach(i=>{
      const b=document.createElement('button');b.type='button';b.dataset.task=i.key;b.className=i.done?'done':'blue';
      const icon=document.createElement('span'),name=document.createElement('b'),state=document.createElement('small');
      icon.textContent=i.done?'✅':i.icon;name.textContent=i.label;state.textContent=i.done?t('Done','เสร็จแล้ว','ပြီးပြီ'):t('Open ›','เปิด ›','ဖွင့် ›');
      b.append(icon,name,state);b.onclick=i.open;box.append(b);
    });
    const note=document.createElement('p');note.className='subtle';note.textContent=t('Checked from this phone only.','ตรวจจากเครื่องนี้เท่านั้น','ဒီဖုန်းမှာ လုပ်ထားတာကိုပဲ ပြပါသည်။');
    box.append(note);root.prepend(box);
  };
})();
