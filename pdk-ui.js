/* PDK UI refresh. Presentation only: saving still goes through the app's own quantity input. */
(function(){
  'use strict';
  if(window.__pdkUi)return;window.__pdkUi=true;
  const root=document.documentElement;
  const isStaff=/staff/i.test(location.pathname);
  const lang=()=>{try{const v=localStorage.getItem('tctl-lang');return v==='th'||v==='my'?v:'en'}catch(_){return 'en'}};
  const T={
    en:{archive:'Archive',back:'Date',calc:'Calc',counter:'Count',save:'Save',share:'Share',add:'Add',expand:'Show full date card',collapse:'Make date card smaller',added:'added',confirm:'✓ Add'},
    th:{archive:'คลังเก็บ',back:'ย้อน',calc:'คิด',counter:'นับ',save:'รูป',share:'แชร์',add:'เพิ่ม',expand:'ขยายการ์ดวันที่',collapse:'ย่อการ์ดวันที่',added:'เพิ่มแล้ว',confirm:'✓ เพิ่ม',tickets:'ใบ',more:'⋮ เพิ่มเติม',departments:'แผนก'},
    my:{archive:'သိမ်းဆည်း',back:'အရင်',calc:'တွက်',counter:'ရေတွက်',save:'သိမ်း',share:'မျှဝေ',add:'ထည့်',expand:'ရက်စွဲကတ် ချဲ့ရန်',collapse:'ရက်စွဲကတ် ချုံ့ရန်',added:'ထည့်ပြီး',confirm:'✓ ထည့်မည်',tickets:'စောင်',more:'⋮ နောက်ထပ်',departments:'ဌာန'}
  };
  const t=k=>(T[lang()]&&T[lang()][k])||T.en[k]||'';
  /* Every write is conditional: an unconditional write inside an observer can loop with the translator. */
  const attr=(el,n,v)=>{if(el.getAttribute(n)!==v)el.setAttribute(n,v)};
  const text=(el,v)=>{if(el.textContent!==v){el.setAttribute('data-no-translate','');el.textContent=v}};

  const phone=window.matchMedia('(max-width:600px)');
  const expanded=()=>{try{return localStorage.getItem('pdk-dt-expanded')==='1'}catch(_){return false}};
  let open=expanded();
  function dateCard(){
    const card=document.querySelector('#pdkDateTimeDock #appDateTime,#pdkStaffDateTimeDock #appDateTime');
    const compact=phone.matches&&!open;
    if(root.classList.contains('pdk-dt-compact')!==compact)root.classList.toggle('pdk-dt-compact',compact);
    if(!card)return;
    let b=card.querySelector('.pdk-dt-toggle');
    if(!phone.matches){if(b)b.remove();return}
    if(!b){
      b=document.createElement('button');b.type='button';b.className='pdk-dt-toggle';b.setAttribute('data-no-translate','');
      b.addEventListener('click',e=>{e.stopPropagation();open=!open;try{localStorage.setItem('pdk-dt-expanded',open?'1':'0')}catch(_){}dateCard();window.dispatchEvent(new Event('resize'))});
      card.appendChild(b);
    }
    text(b,open?'▲':'▼');attr(b,'aria-label',t(open?'collapse':'expand'));attr(b,'aria-expanded',String(open));
  }

  const LABELS={addBtn:null,ticketArchiveOpen:'archive',backdateDateOpen:'back',ticketRangeCalcBtn:'calc',entryCounterOpen:'counter',saveBtn:'save',shareBtn:'share'};
  function toolbar(){
    for(const [id,key] of Object.entries(LABELS)){
      if(!key)continue;
      const el=document.querySelector('#pageContent .actions:is(.ticket-toolbar,.staff-dept-toolbar)>#'+id);
      if(!el)continue;
      attr(el,'data-pdk-label',t(key));
      /* The archive button carries its own English word; keep just the icon above the label. */
      if(id==='ticketArchiveOpen')text(el,'🗂');
    }
  }

  function wording(){
    if(lang()==='en')return;
    document.querySelectorAll('#ticketCards .soldrow small').forEach(el=>text(el,t('tickets')));
    document.querySelectorAll('#ticketCards [data-more]').forEach(el=>text(el,t('more')));
    document.querySelectorAll('#pageContent .empty p').forEach(el=>{
      if(/to create your first real ticket/i.test(el.textContent))text(el,lang()==='th'?'กด “เพิ่มตั๋ว” เพื่อสร้างตั๋วแรก':'ပထမဆုံး လက်မှတ်ဖန်တီးရန် “ထည့်ရန်” ကို နှိပ်ပါ');
    });
    document.querySelectorAll('#pageContent span,#pageContent small').forEach(el=>{
      const m=!el.children.length&&/^(\d+) departments?$/.exec(el.textContent.trim());
      if(m)text(el,t('departments')+' '+m[1]);
    });
  }

  let toastTimer=0;
  function toast(message){
    let el=document.querySelector('.pdk-ui-toast');
    if(!el){el=document.createElement('div');el.className='pdk-ui-toast';el.setAttribute('role','status');el.setAttribute('data-no-translate','');document.body.appendChild(el)}
    el.textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.remove(),2200);
  }

  /* Owner ticket cards only: Staff has its own sale-draft controls. */
  function steppers(){
    if(isStaff)return;
    document.querySelectorAll('#ticketCards input.qty[data-qty]').forEach(input=>{
      if(input.parentElement.classList.contains('pdk-step'))return;
      const row=document.createElement('div'),add=document.createElement('button');
      row.className='pdk-step';row.setAttribute('data-no-translate','');
      add.type='button';add.className='pdk-add';add.setAttribute('data-no-translate','');
      const value=()=>Math.max(0,Math.floor(Number(input.value))||0);
      const paint=()=>{const n=value();add.classList.toggle('is-on',n>0);add.textContent=t('confirm')+' +'+n};
      const button=(label,delta)=>{
        const b=document.createElement('button');b.type='button';b.textContent=label;
        b.setAttribute('aria-label',(delta>0?'+1':'-1'));
        /* Keep the field focused so tapping a step does not save early. */
        b.addEventListener('pointerdown',e=>e.preventDefault());
        b.addEventListener('click',()=>{const n=Math.max(0,value()+delta);input.value=n?String(n):'';paint()});
        return b;
      };
      attr(input,'placeholder','0');
      const card=input.closest('.ticket');
      card?.querySelector('[data-clear]')?.setAttribute('aria-label',lang()==='th'?'ล้างจำนวน':lang()==='my'?'အရေအတွက်ရှင်းရန်':'Clear quantity');
      card?.querySelector('[data-more]')?.setAttribute('aria-label',lang()==='th'?'เพิ่มเติม':lang()==='my'?'နောက်ထပ်':'More options');
      input.before(row);row.append(button('−',-1),input,button('+',1));row.after(add);
      input.addEventListener('input',paint);
      input.addEventListener('blur',()=>{
        const n=value();add.classList.remove('is-on');
        if(n>0){const name=input.closest('.ticket')?.querySelector('h3')?.textContent||'';toast('✓ +'+n+' '+t('added')+(name?' · '+name:''))}
      },true);
      add.addEventListener('pointerdown',e=>e.preventDefault());
      add.addEventListener('click',()=>{input.focus({preventScroll:true});input.blur()});
    });
  }

  function apply(){
    attr(root,'data-pdk-lang',lang());
    dateCard();toolbar();steppers();wording();
  }
  let queued=false;
  const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;apply()})};
  function start(){
    apply();
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
    phone.addEventListener?.('change',schedule);
    window.addEventListener('storage',schedule);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
