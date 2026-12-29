/* Daily duty roster (สรุปตำแหน่งประจำวัน). Entries are kept on this device only. */
(function(){
  'use strict';
  const LAYOUT_KEY='pdk-roster-layout', DAY_KEY='pdk-roster-day:';
  const DEFAULT_LAYOUT={
    department:'บริการ',
    posts:['หน้าบ้าน','ลานกิจกรรม','ลานสกู้ตเตอร์','โรงฟอสซิล','คนเดินมีท&กรี๊ด'].map((name,i)=>({id:'p'+i,name})),
    breaks:['11.00 ~ 12.00','12.00 ~ 13.00','13.00 ~ 14.00','14.00 ~ 15.00','15.00 ~ 16.00'].map((name,i)=>({id:'b'+i,name}))
  };
  const NAMES_KEY='pdk-roster-names';
  const DEFAULT_NAMES=[['มิน','Min'],['เบ็น','Ben'],['แก้ม','Kaem'],['มินนี่','Minnie'],['ฝน','Fon'],['เปิ้ล','Ple'],['โม','Mo']].map(([th,en])=>({th,en}));
  /* Burmese shown under the Thai text on screen only; shared reports stay in Thai. */
  const BURMESE={'หน้าบ้าน':'အရှေ့ဘက် (ဝင်ပေါက်)','ลานกิจกรรม':'လှုပ်ရှားမှုကွင်း','ลานสกู้ตเตอร์':'စကူတာကွင်း','โรงฟอสซิล':'ရုပ်ကြွင်းပြခန်း','คนเดินมีท&กรี๊ด':'လမ်းလျှောက် Meet & Greet','บริการ':'ဝန်ဆောင်မှု'};
  const burmese=item=>item.my||BURMESE[item.name]||'';
  const sub=my=>my?el('span',{class:'pdk-ro-my',lang:'my'},my):null;
  const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch(e){return null}};
  const write=(key,value)=>{
    try{
      localStorage.setItem(key,JSON.stringify(value));
      if(activeDb&&cloudReady){
        let request=null;
        if(key===LAYOUT_KEY||key===NAMES_KEY){
          request=activeDb.from('daily_duty_roster_settings').upsert({
            id:'global',layout:read(LAYOUT_KEY)||JSON.parse(JSON.stringify(DEFAULT_LAYOUT)),
            names:nameList(),updated_by:cloudUserId,updated_at:new Date().toISOString()
          },{onConflict:'id'});
        }else if(key.startsWith(DAY_KEY)){
          request=activeDb.from('daily_duty_roster_days').upsert({
            roster_date:key.slice(DAY_KEY.length),roster_data:value,
            updated_by:cloudUserId,updated_at:new Date().toISOString()
          },{onConflict:'roster_date'});
        }
        if(request)request.then(({error})=>{if(error){cloudError=error.message||'Cloud save failed';console.warn('Daily Duty Roster cloud save failed:',error)}}).catch(error=>{cloudError=error.message||'Cloud save failed';console.warn('Daily Duty Roster cloud save failed:',error)});
      }
      return true;
    }catch(e){return false}
  };
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok'}).format(new Date());
  let date='', editing=false, activeDb=null, cloudUserId=null, cloudReady=false, cloudError='', cloudChannel=null;
  const FOLD_KEY='pdk-roster-collapsed';
  const folded=()=>{const s=read(FOLD_KEY);return Array.isArray(s)?s:[]};
  const nameList=()=>{const s=read(NAMES_KEY);return Array.isArray(s)?s:DEFAULT_NAMES.map(n=>({...n}))};
  const english=th=>(nameList().find(n=>n.th===th)||{}).en||'';
  const both=th=>{const en=english(th);return en?th+' · '+en:th};

  const el=(tag,attrs,...children)=>{
    const node=document.createElement(tag);
    Object.entries(attrs||{}).forEach(([k,v])=>{if(k.startsWith('on'))node[k]=v;else if(v!==null&&v!==undefined&&v!==false)node.setAttribute(k,v)});
    children.flat().forEach(c=>{if(c!==null&&c!==undefined&&c!==false)node.append(c)});
    return node;
  };
  /* Patch the existing roster DOM instead of replacing the whole panel.
     This keeps the screen stable when Owner/Staff save or receive a live update. */
  function patchNode(current,next){
    if(!current||!next||current.nodeType!==next.nodeType||
      (current.nodeType===1&&current.tagName!==next.tagName)){
      if(current&&current.parentNode)current.parentNode.replaceChild(next,current);
      return next;
    }
    if(current.nodeType===3||current.nodeType===8){
      if(current.nodeValue!==next.nodeValue)current.nodeValue=next.nodeValue;
      return current;
    }
    const wanted=new Set(Array.from(next.attributes).map(a=>a.name));
    Array.from(current.attributes).forEach(a=>{if(!wanted.has(a.name))current.removeAttribute(a.name)});
    Array.from(next.attributes).forEach(a=>{if(current.getAttribute(a.name)!==a.value)current.setAttribute(a.name,a.value)});
    ['onclick','onchange','oninput','onkeydown','onkeyup'].forEach(k=>{if(current[k]!==next[k])current[k]=next[k]||null});
    if('value' in next&&current.value!==next.value)current.value=next.value;
    if('checked' in next&&current.checked!==next.checked)current.checked=next.checked;
    if('disabled' in next&&current.disabled!==next.disabled)current.disabled=next.disabled;
    const oldChildren=Array.from(current.childNodes),newChildren=Array.from(next.childNodes);
    for(let i=0;i<newChildren.length;i++){
      if(!oldChildren[i])current.appendChild(newChildren[i]);
      else patchNode(oldChildren[i],newChildren[i]);
    }
    while(current.childNodes.length>newChildren.length)current.removeChild(current.lastChild);
    return current;
  }
  function renderPanel(panel){
    const current=root.firstElementChild;
    if(current)patchNode(current,panel);
    else root.replaceChildren(panel);
  }
  const layout=()=>{const s=read(LAYOUT_KEY);return s&&Array.isArray(s.posts)&&Array.isArray(s.breaks)?s:JSON.parse(JSON.stringify(DEFAULT_LAYOUT))};
  const day=d=>{const s=read(DAY_KEY+d);return {slots:(s&&s.slots)||{},off:(s&&s.off)||[],teams:(s&&Array.isArray(s.teams))?s.teams:[]}};
  const OUTSIDE='ทีมงานอีเวนต์นอกสถานที่';
  const tomorrow=()=>new Date(Date.parse(today()+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const shownDate=d=>d.split('-').reverse().join('/');

  /* Same layout as the team's paper report: one "name : staff" line per row, Thai year. */
  const PAD={'หน้าบ้าน':15,'ลานกิจกรรม':8,'ลานสกู้ตเตอร์':6,'โรงฟอสซิล':10,'คนเดินมีท&กรี๊ด':2};
  const thaiDate=d=>{const [y,m,dd]=d.split('-');return dd+'/'+m+'/'+String((Number(y)+543)%100).padStart(2,'0')};
  function text(d){
    const l=layout(),v=day(d),names=id=>(v.slots[id]||[]).join(', ');
    const posts=l.posts.map(r=>r.name+' '.repeat(PAD[r.name]||1)+':  '+names(r.id));
    const breaks=l.breaks.map(r=>r.name+'  :  '+names(r.id));
    const off=v.off.length?v.off.map((n,i)=>(i+1)+') '+n):['-'];
    return ['สรุปตำแหน่งประจำวัน','ฝ่าย :  '+l.department,'วันที่'+' '.repeat(22)+': '+thaiDate(d),...posts,'—————————————-','รายงานเวลาพัก',...breaks,'———————————————','พนักงานหยุด',...off,...((v.slots.outside||[]).length||v.teams.length?['———————————————',OUTSIDE,...(v.slots.outside||[]).map((n,i)=>(i+1)+') '+n),...v.teams.map(x=>x.name+'  :  '+(x.members||[]).join(', '))]:[])].join('\n');
  }

  function styles(){
    if(document.getElementById('pdkRosterStyle'))return;
    document.head.append(el('style',{id:'pdkRosterStyle'},`
.pdk-ro-my{display:block;margin-top:2px;font-size:12px;font-weight:500;line-height:1.7;color:#a9d4ff}
.pdk-ro-top{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}
.pdk-ro-top label{display:block;font-size:12px;color:#b7c7d8;min-width:0}
.pdk-ro-top input{width:100%;min-width:0;min-height:44px;margin-top:4px;box-sizing:border-box}
.pdk-ro-days{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}
.pdk-ro-days button{min-height:46px}
.pdk-ro-card{margin-top:14px;border:1px solid rgba(244,202,112,.3);border-radius:14px;overflow:hidden}
.pdk-ro-card>h3{margin:0;font-size:15px;background:rgba(244,202,112,.12)}
.pdk-ro-card>h3>button{display:flex;align-items:center;gap:8px;width:100%;min-height:48px;margin:0;padding:9px 12px;border:0;border-radius:0;background:none;box-shadow:none;color:#f4ca70;font:inherit;text-align:left}
.pdk-ro-card>h3 .pdk-ro-title{flex:1;min-width:0}
.pdk-ro-card>h3 .pdk-ro-count{font-size:12px;color:#b7c7d8;white-space:nowrap}
body.theme-light .pdk-ro-card>h3>button{color:#80520b}
.pdk-ro-sticky{position:sticky;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:20;display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;padding:8px;border-radius:16px;background:rgba(10,32,55,.96);box-shadow:0 -4px 16px rgba(0,0,0,.35)}
.pdk-ro-sticky button{min-height:48px}
@media(min-width:760px){.pdk-ro-sticky{bottom:12px}}
.pdk-ro-row{display:flex;align-items:center;gap:8px;padding:9px 12px;border-top:1px solid rgba(255,255,255,.08)}
.pdk-ro-main{flex:1;min-width:0}
.pdk-ro-name{font-weight:800;font-size:13px;overflow-wrap:anywhere}
.pdk-ro-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.pdk-ro-chips span{padding:4px 9px;border-radius:999px;background:#123a5c;font-size:13px}
.pdk-ro-row button{flex:0 0 auto;min-width:44px;min-height:44px;padding:6px 10px}
.pdk-ro-add{display:block;width:calc(100% - 24px);margin:8px 12px 10px;min-height:40px}
.pdk-ro-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}
.pdk-ro-actions button{min-height:48px}
.pdk-ro-sheet{position:fixed;inset:0;z-index:100010;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}
.pdk-ro-box{width:100%;max-width:520px;max-height:82dvh;display:flex;flex-direction:column;background:#0a2037;border:1px solid #294764;border-radius:18px 18px 0 0;padding:14px}
.pdk-ro-list{overflow:auto;margin:10px 0;flex:1;min-height:60px}
.pdk-ro-pick{display:flex;align-items:center;gap:10px;min-height:46px;padding:4px 2px;border-bottom:1px solid rgba(255,255,255,.08)}
.pdk-ro-pick input{width:22px;height:22px;flex:0 0 22px;margin:0}
.pdk-ro-pick small{color:#9fb3c8;margin-left:auto;text-align:right}
.pdk-ro-extra{display:flex;gap:8px;margin-bottom:8px}
.pdk-ro-extra input{flex:1;width:0;min-width:0}`));
  }

  window.renderDutyRoster=async function(ctx){
    styles();
    const root=ctx.root,t=(en,th,my)=>ctx.lang()==='th'?th:ctx.lang()==='my'?my:en;
    if(!date)date=today();
    root.dataset.uiPage='roster';

    function save(value){if(!write(DAY_KEY+date,value))alert(t('Could not save on this phone.','บันทึกในเครื่องไม่ได้','ဖုန်းထဲ သိမ်းလို့မရပါ။'))}
    async function loadCloudDay(dayDate){
      if(!activeDb||!cloudReady)return;
      const {data,error}=await activeDb.from('daily_duty_roster_days').select('roster_data').eq('roster_date',dayDate).maybeSingle();
      if(error)throw error;
      if(data&&data.roster_data)localStorage.setItem(DAY_KEY+dayDate,JSON.stringify(data.roster_data));
      else{
        const local=read(DAY_KEY+dayDate);
        if(local){
          const saved=await activeDb.from('daily_duty_roster_days').upsert({roster_date:dayDate,roster_data:local,updated_by:cloudUserId},{onConflict:'roster_date',ignoreDuplicates:true});
          if(saved.error)throw saved.error;
          const latest=await activeDb.from('daily_duty_roster_days').select('roster_data').eq('roster_date',dayDate).maybeSingle();
          if(latest.error)throw latest.error;
          if(latest.data&&latest.data.roster_data)localStorage.setItem(DAY_KEY+dayDate,JSON.stringify(latest.data.roster_data));
        }
      }
    }
    async function connectSharedRoster(){
      activeDb=ctx.sb;
      if(!activeDb||!activeDb.auth)throw new Error('Shared database connection is unavailable');
      const auth=await activeDb.auth.getUser();
      cloudUserId=auth&&auth.data&&auth.data.user?auth.data.user.id:null;
      if(!cloudUserId)throw new Error('Please sign in again to sync the duty roster');
      const settings=await activeDb.from('daily_duty_roster_settings').select('layout,names').eq('id','global').maybeSingle();
      if(settings.error)throw settings.error;
      if(settings.data){
        localStorage.setItem(LAYOUT_KEY,JSON.stringify(settings.data.layout));
        localStorage.setItem(NAMES_KEY,JSON.stringify(settings.data.names));
      }else{
        const seeded=await activeDb.from('daily_duty_roster_settings').upsert({id:'global',layout:layout(),names:nameList(),updated_by:cloudUserId},{onConflict:'id',ignoreDuplicates:true});
        if(seeded.error)throw seeded.error;
        const latest=await activeDb.from('daily_duty_roster_settings').select('layout,names').eq('id','global').maybeSingle();
        if(latest.error)throw latest.error;
        if(latest.data){localStorage.setItem(LAYOUT_KEY,JSON.stringify(latest.data.layout));localStorage.setItem(NAMES_KEY,JSON.stringify(latest.data.names))}
      }
      cloudReady=true;
      await loadCloudDay(date);
      if(!cloudChannel){
        cloudChannel=activeDb.channel('pdk-shared-daily-duty-roster')
          .on('postgres_changes',{event:'*',schema:'public',table:'daily_duty_roster_settings'},async()=>{
            try{
              const latest=await activeDb.from('daily_duty_roster_settings').select('layout,names').eq('id','global').maybeSingle();
              if(latest.error)throw latest.error;
              if(latest.data){
                const nextLayout=JSON.stringify(latest.data.layout),nextNames=JSON.stringify(latest.data.names);
                const changed=localStorage.getItem(LAYOUT_KEY)!==nextLayout||localStorage.getItem(NAMES_KEY)!==nextNames;
                if(changed){
                  localStorage.setItem(LAYOUT_KEY,nextLayout);localStorage.setItem(NAMES_KEY,nextNames);
                  if(root.isConnected&&root.dataset.uiPage==='roster')draw();
                }
              }
            }catch(error){console.warn('Could not refresh shared duty roster settings:',error)}
          })
          .on('postgres_changes',{event:'*',schema:'public',table:'daily_duty_roster_days'},async(payload)=>{
            const changedDate=(payload.new&&payload.new.roster_date)||(payload.old&&payload.old.roster_date);
            if(changedDate!==date)return;
            try{
              const latest=await activeDb.from('daily_duty_roster_days').select('roster_data').eq('roster_date',date).maybeSingle();
              if(latest.error)throw latest.error;
              const storageKey=DAY_KEY+date;
              const nextData=latest.data?JSON.stringify(latest.data.roster_data):null;
              const currentData=localStorage.getItem(storageKey);
              if(nextData===currentData)return;
              if(nextData!==null)localStorage.setItem(storageKey,nextData);
              else localStorage.removeItem(storageKey);
              if(root.isConnected&&root.dataset.uiPage==='roster')draw();
            }catch(error){console.warn('Could not refresh shared duty roster day:',error)}
          }).subscribe();
      }
      cloudError='';
    }
    function saveLayout(l){write(LAYOUT_KEY,l);draw()}

    function addName(th,en){
      const list=nameList();if(list.some(n=>n.th===th))return false;
      list.push({th,en});write(NAMES_KEY,list);return true;
    }
    async function askName(current){
      const th=await ctx.prompt(t('Name in Thai','ชื่อภาษาไทย','ထိုင်းအမည်'),current?current.th:'');if(!th||!th.trim())return null;
      const en=await ctx.prompt(t('Name in English','ชื่อภาษาอังกฤษ','English အမည်'),current?current.en:'');if(en===null)return null;
      return {th:th.trim().slice(0,40),en:en.trim().slice(0,40)};
    }
    async function renameStaff(old){
      const next=await askName(old);if(!next)return;
      const list=nameList(),i=list.findIndex(n=>n.th===old.th);if(i<0)return;
      if(next.th!==old.th&&list.some(n=>n.th===next.th)){alert(t('This name already exists.','มีชื่อนี้แล้ว','ဒီအမည် ရှိပြီးသားပါ။'));return}
      list[i]=next;write(NAMES_KEY,list);
      const value=day(date),swap=a=>a.map(n=>n===old.th?next.th:n);
      value.off=swap(value.off);Object.keys(value.slots).forEach(k=>value.slots[k]=swap(value.slots[k]));
      value.teams.forEach(x=>x.members=swap(x.members||[]));
      save(value);draw();
    }
    function namesCard(){
      return el('section',{class:'pdk-ro-card'},el('h3',{},t('Staff names','รายชื่อพนักงาน','ဝန်ထမ်းအမည်များ')),
        nameList().map(n=>el('div',{class:'pdk-ro-row'},el('div',{class:'pdk-ro-main'},el('div',{class:'pdk-ro-name'},both(n.th))),
          el('button',{type:'button',class:'blue','aria-label':'Rename '+n.th,onclick:()=>renameStaff(n)},'✏️'),
          el('button',{type:'button',class:'red','aria-label':'Delete '+n.th,onclick:async()=>{if(!(await ctx.confirm(t('Remove this name from the list?','ลบชื่อนี้ออกจากรายการ?','ဒီအမည်ကို စာရင်းကနေ ဖျက်မလား?')+'\n'+both(n.th))))return;write(NAMES_KEY,nameList().filter(x=>x.th!==n.th));draw()}},'✕'))),
        el('button',{type:'button',class:'blue pdk-ro-add','data-roster-add-name':'',onclick:async()=>{const n=await askName();if(!n)return;if(!addName(n.th,n.en))alert(t('This name already exists.','มีชื่อนี้แล้ว','ဒီအမည် ရှိပြီးသားပါ။'));draw()}},'＋ '+t('Add name','เพิ่มชื่อ','အမည်ထည့်')));
    }

    function picker(title,slotId){
      const value=day(date),l=layout(),isOff=slotId===null;
      const teamId=!isOff&&slotId.startsWith('team:')?slotId.slice(5):null;
      const current=isOff?value.off:teamId?((value.teams.find(x=>x.id===teamId)||{}).members||[]):(value.slots[slotId]||[]);
      const chosen=new Set(current);
      const names=[...new Set([...nameList().map(n=>n.th),...chosen,...value.off])];
      const where=name=>value.off.includes(name)?t('Day off','หยุด','ပိတ်ရက်'):[...[...l.posts,{id:'outside',name:OUTSIDE}].filter(p=>p.id!==slotId&&(value.slots[p.id]||[]).includes(name)).map(p=>p.name),...value.teams.filter(x=>x.id!==teamId&&(x.members||[]).includes(name)).map(x=>x.name)].join(', ');
      const list=el('div',{class:'pdk-ro-list'});
      const addRow=name=>{
        const box=el('input',{type:'checkbox'});box.checked=chosen.has(name);
        box.disabled=!isOff&&value.off.includes(name);
        box.onchange=()=>box.checked?chosen.add(name):chosen.delete(name);
        list.append(el('label',{class:'pdk-ro-pick'},box,el('span',{},both(name)),el('small',{},where(name))));
      };
      names.forEach(addRow);
      const input=el('input',{type:'text',maxlength:'40',placeholder:t('New name (Thai)','ชื่อใหม่ (ไทย)','အမည်သစ် (ထိုင်း)')});
      const inputEn=el('input',{type:'text',maxlength:'40',placeholder:'English'});
      const sheet=el('div',{class:'pdk-ro-sheet','data-no-translate':''});
      const add=()=>{const n=input.value.trim();if(!n)return;addName(n,inputEn.value.trim());if(!names.includes(n)){names.push(n);chosen.add(n);addRow(n)}input.value='';inputEn.value=''};
      const done=()=>{
        if(input.value.trim())add();
        const next=day(date),picked=names.filter(n=>chosen.has(n));
        if(isOff){
          next.off=picked;
          Object.keys(next.slots).forEach(k=>next.slots[k]=next.slots[k].filter(n=>!chosen.has(n)));
          next.teams.forEach(x=>x.members=(x.members||[]).filter(n=>!chosen.has(n)));
        }else if(teamId){const team=next.teams.find(x=>x.id===teamId);if(team)team.members=picked}
        else next.slots[slotId]=picked;
        save(next);sheet.remove();draw();
      };
      sheet.append(el('div',{class:'pdk-ro-box'},
        el('b',{},title),
        el('div',{class:'pdk-ro-extra',style:'margin-top:10px'},input,inputEn,el('button',{type:'button',class:'blue',onclick:add},'+')),
        list,
        el('div',{class:'pdk-ro-actions',style:'margin-top:0'},el('button',{type:'button',onclick:()=>sheet.remove()},t('Cancel','ยกเลิก','မလုပ်တော့ပါ')),el('button',{type:'button',class:'gold',onclick:done},t('Done','ตกลง','ပြီးပြီ')))));
      sheet.onclick=e=>{if(e.target===sheet)sheet.remove()};
      document.body.append(sheet);
    }

    function row(item,names,slotId,group){
      const main=el('div',{class:'pdk-ro-main'},el('div',{class:'pdk-ro-name'},item.name,sub(burmese(item))),names.length?el('div',{class:'pdk-ro-chips'},names.map(n=>el('span',{},both(n)))):null);
      if(editing&&group)return el('div',{class:'pdk-ro-row'},main,
        el('button',{type:'button',class:'blue','aria-label':'Rename',onclick:async()=>{const n=await ctx.prompt(t('Name (Thai)','ชื่อ (ไทย)','အမည် (ထိုင်း)'),item.name);if(!n||!n.trim())return;const my=group==='posts'?await ctx.prompt(t('Burmese (optional)','ภาษาพม่า (ไม่บังคับ)','မြန်မာလို (မထည့်လည်းရ)'),burmese(item)):'';if(my===null)return;const l=layout(),x=l[group].find(r=>r.id===item.id);x.name=n.trim().slice(0,60);x.my=my.trim().slice(0,60);saveLayout(l)}},'✏️'),
        el('button',{type:'button',class:'red','aria-label':'Delete',onclick:async()=>{if(!(await ctx.confirm(t('Delete this row?','ลบแถวนี้?','ဒီအတန်းကို ဖျက်မလား?')+'\n'+item.name)))return;const l=layout();l[group]=l[group].filter(x=>x.id!==item.id);saveLayout(l)}},'✕'));
      return el('div',{class:'pdk-ro-row'},main,el('button',{type:'button',class:'blue','aria-label':item.name,'data-roster-pick':slotId===null?'off':slotId,onclick:()=>picker(slotId==='outside'?OUTSIDE:item.name,slotId)},'＋'));
    }

    function section(key,title,my,count,...body){
      const open=editing||!folded().includes(key);
      return el('section',{class:'pdk-ro-card'},el('h3',{},el('button',{type:'button','aria-expanded':String(open),'data-roster-fold':key,onclick:()=>{const f=folded();write(FOLD_KEY,f.includes(key)?f.filter(k=>k!==key):[...f,key]);draw()}},
        el('span',{class:'pdk-ro-title'},title,sub(my)),el('span',{class:'pdk-ro-count'},String(count)+' 👤'),el('span',{'aria-hidden':'true'},open?'▾':'▸'))),open?body.flat(Infinity):null);
    }
    const people=lists=>new Set(lists.flat()).size;

    function card(title,my,group){
      const l=layout(),v=day(date);
      return section(group,title,my,people(l[group].map(item=>v.slots[item.id]||[])),l[group].map(item=>row(item,v.slots[item.id]||[],item.id,group)),
        editing?el('button',{type:'button',class:'blue pdk-ro-add',onclick:async()=>{const n=await ctx.prompt(t('New row name','ชื่อแถวใหม่','အတန်းအသစ် အမည်'),'');if(!n||!n.trim())return;const my=group==='posts'?await ctx.prompt(t('Burmese (optional)','ภาษาพม่า (ไม่บังคับ)','မြန်မာလို (မထည့်လည်းရ)'),''):'';if(my===null)return;const next=layout();next[group].push({id:group[0]+Date.now().toString(36),name:n.trim().slice(0,60),my:my.trim().slice(0,60)});saveLayout(next)}},'＋ '+t('Add row','เพิ่มแถว','အတန်းထည့်')):null);
    }

    async function teamName(current){
      const n=await ctx.prompt(t('Team / place name','ชื่อทีม / สถานที่','အဖွဲ့ / နေရာ အမည်'),current);
      return n&&n.trim()?n.trim().slice(0,60):null;
    }
    function outsideRows(){
      const v=day(date);
      return [row({name:t('Staff going out','พนักงานออกนอกสถานที่','အပြင်ထွက်မည့် ဝန်ထမ်း')+' ('+(v.slots.outside||[]).length+')'},v.slots.outside||[],'outside',null),
        ...v.teams.map(team=>el('div',{class:'pdk-ro-row'},
          el('div',{class:'pdk-ro-main'},el('div',{class:'pdk-ro-name'},team.name),(team.members||[]).length?el('div',{class:'pdk-ro-chips'},team.members.map(n=>el('span',{},both(n)))):null),
          el('button',{type:'button',class:'blue','aria-label':'Choose staff','data-roster-team-pick':team.id,onclick:()=>picker(team.name,'team:'+team.id)},'＋'),
          el('button',{type:'button',class:'blue','aria-label':'Rename team',onclick:async()=>{const n=await teamName(team.name);if(!n)return;const next=day(date),x=next.teams.find(r=>r.id===team.id);if(x){x.name=n;save(next);draw()}}},'✏️'),
          el('button',{type:'button',class:'red','aria-label':'Delete team',onclick:async()=>{if(!(await ctx.confirm(t('Delete this team?','ลบทีมนี้?','ဒီအဖွဲ့ကို ဖျက်မလား?')+'\n'+team.name)))return;const next=day(date);next.teams=next.teams.filter(r=>r.id!==team.id);save(next);draw()}},'✕'))),
        el('button',{type:'button',class:'blue pdk-ro-add','data-roster-add-team':'',onclick:async()=>{const n=await teamName('');if(!n)return;const next=day(date),id='o'+Date.now().toString(36);next.teams.push({id,name:n,members:[]});save(next);draw();picker(n,'team:'+id)}},'＋ '+t('Add team','เพิ่มทีม','အဖွဲ့ထည့်'))];
    }

    async function share(){
      const message=text(date);
      if(!navigator.share){await copy();ctx.log('share',date);return}
      const done=()=>window.pdkMarkDone&&window.pdkMarkDone('roster',date);
      try{await navigator.share({text:message});done();ctx.log('share',date)}
      catch(e){if(e.name!=='AbortError')await copy()}
    }
    async function copy(){
      try{await navigator.clipboard.writeText(text(date));window.pdkMarkDone&&window.pdkMarkDone('roster',date);alert(t('Copied. Paste it into your chat.','คัดลอกแล้ว นำไปวางในแชตได้','ကူးပြီးပါပြီ။ Chat ထဲ Paste လုပ်ပါ။'))}
      catch(e){await ctx.prompt(t('Copy this text','คัดลอกข้อความนี้','ဒီစာကို ကူးပါ'),text(date))}
    }
    async function copyPrevious(){
      let from='',previous=null;
      if(activeDb&&cloudReady){
        try{
          const result=await activeDb.from('daily_duty_roster_days').select('roster_date,roster_data').lt('roster_date',date).order('roster_date',{ascending:false}).limit(1).maybeSingle();
          if(result.error)throw result.error;
          if(result.data){from=result.data.roster_date;previous=result.data.roster_data}
        }catch(error){console.warn('Could not load the previous shared duty roster:',error)}
      }
      if(!previous){
        let keys=[];try{keys=Object.keys(localStorage).filter(k=>k.startsWith(DAY_KEY)&&k.slice(DAY_KEY.length)<date).sort()}catch(e){}
        if(keys.length){from=keys[keys.length-1].slice(DAY_KEY.length);previous=read(DAY_KEY+from)}
      }
      if(!previous){alert(t('No earlier roster is available.','ไม่มีตารางก่อนหน้า','အရင်တာဝန်ဇယား မရှိသေးပါ။'));return}
      if(!(await ctx.confirm(t('Replace this day with the roster of ','แทนที่ด้วยตารางวันที่ ','ဒီနေ့ဇယားကို အောက်ပါရက်ဇယားနဲ့ အစားထိုးမလား: ')+shownDate(from))))return;
      save(previous);draw();
    }

    function draw(){
      if(!root.isConnected||root.dataset.uiPage!=='roster')return;
      const l=layout(),v=day(date);
      const dept=el('input',{type:'text',value:l.department,maxlength:'40'});
      dept.onchange=()=>{const next=layout();next.department=dept.value.trim()||DEFAULT_LAYOUT.department;saveLayout(next)};
      const when=el('input',{type:'date',value:date});
      when.onchange=()=>{date=when.value||today();loadCloudDay(date).then(draw).catch(error=>{cloudError=error.message||'Cloud sync failed';draw()})};
      renderPanel(el('section',{class:'panel','data-no-translate':''},
        el('div',{class:'section-title'},el('h2',{},'📋 สรุปตำแหน่งประจำวัน',sub('နေ့စဉ် တာဝန်နေရာ အနှစ်ချုပ်')),el('button',{type:'button',class:editing?'gold':'blue','data-roster-edit':'',onclick:()=>{editing=!editing;draw()}},editing?t('✓ Done','✓ เสร็จ','✓ ပြီးပြီ'):t('✏️ Edit','✏️ แก้ไข','✏️ ပြင်ရန်'))),
        el('div',{class:'pdk-ro-top'},el('label',{},'ฝ่าย',sub('ဌာန'),dept,sub(BURMESE[l.department])),el('label',{},'วันที่',sub('ရက်စွဲ'),when)),
        el('div',{class:'pdk-ro-days'},[[today(),t('Today','วันนี้','ဒီနေ့'),'today'],[tomorrow(),t('Tomorrow','พรุ่งนี้','မနက်ဖြန်'),'tomorrow']].map(([d,label,key])=>el('button',{type:'button',class:date===d?'gold':'blue','aria-pressed':String(date===d),'data-roster-day':key,onclick:()=>{date=d;loadCloudDay(date).then(draw).catch(error=>{cloudError=error.message||'Cloud sync failed';draw()})}},label+' · '+shownDate(d).slice(0,5)))),
        el('p',{class:'subtle'},cloudReady?t('Shared live with all Owner and Staff accounts.','แชร์ข้อมูลแบบเรียลไทม์กับ Owner และ Staff ทุกบัญชี','Owner နဲ့ Staff အကောင့်အားလုံးနဲ့ အချိန်နှင့်တပြေးညီ မျှဝေထားသည်။'):cloudError?t('Cloud sync unavailable: ','ไม่สามารถซิงก์คลาวด์ได้: ','Cloud Sync မရပါ: ')+cloudError:t('Connecting to shared roster…','กำลังเชื่อมต่อตารางเวรร่วม…','Shared Roster ချိတ်ဆက်နေသည်…')),
        editing?namesCard():null,
        card('ตำแหน่ง','တာဝန်နေရာ','posts'),card('รายงานเวลาพัก','နားချိန်','breaks'),
        section('off','พนักงานหยุด','ပိတ်ရက်ယူသော ဝန်ထမ်း',v.off.length,row({name:t('Day off','หยุด','ပိတ်ရက်')+' ('+v.off.length+')'},v.off,null,null)),
        section('outside',OUTSIDE,'အပြင်ထွက် ပွဲအဖွဲ့',people([v.slots.outside||[],...v.teams.map(x=>x.members||[])]),outsideRows()),
        el('div',{class:'pdk-ro-actions'},
          el('button',{type:'button',onclick:copyPrevious},'📅 '+t('Use previous','ใช้ของเดิม','အရင်ဇယား ယူ')),
          el('button',{type:'button',class:'red',onclick:async()=>{if(await ctx.confirm(t('Clear all names for this day?','ล้างชื่อทั้งหมดของวันนี้?','ဒီရက်ရဲ့ အမည်အားလုံး ရှင်းမလား?'))){save({slots:{},off:[],teams:[]});draw()}}},'🗑 '+t('Clear','ล้าง','ရှင်း'))),
        el('div',{class:'pdk-ro-sticky'},
          el('button',{type:'button',class:'gold','data-roster-share':'',onclick:share},'📤 '+t('Share text','แชร์ข้อความ','စာ Share')),
          el('button',{type:'button',class:'blue',onclick:copy},'📝 '+t('Copy text','คัดลอกข้อความ','စာ ကူးယူ')))));
    }

    try{await connectSharedRoster()}catch(error){cloudReady=false;cloudError=error.message||'Cloud sync unavailable';console.error('Daily Duty Roster shared sync could not start:',error)}
    draw();
  };
})();
