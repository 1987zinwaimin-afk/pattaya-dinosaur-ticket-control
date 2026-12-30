(function(){
'use strict';
const PAGE_ID='dinotips';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const copy={
 en:{nav:'Dino Meet & Greet Tips',title:'Dino Meet & Greet · Daily Tips',desc:'Record up to five tip payments each day. Shared by Owner and Staff.',date:'Business date',time:'Received time',amount:'Tip amount (THB)',add:'＋ Add tip',daily:'Daily total',monthly:'Monthly total',entries:'Entries this month',left:'slots remaining today',empty:'No tip entries for this month yet.',staff:'Recorded by',slot:'Entry',save:'Save tip',owner:'Owner management',staffLock:'Staff can add new entries only. Editing and deleting are disabled.',loading:'Loading shared tip records…',error:'Could not load tip records',saved:'Tip entry saved.',deleted:'Tip entry deleted.',updated:'Tip entry updated.',edit:'Edit',delete:'Delete',back:'Back',todayOnly:'Staff can record tips for today only.',limit:'This date already has five entries.',confirmDelete:'Delete this tip entry permanently?',badAmount:'Enter an amount of zero or more.',report:'Save / Share report image',reportTitle:'Dino Meet & Greet · Tip Report',reportTotal:'Total tips',reportEntries:'Entries',reportPage:'Page',reportGenerated:'Generated',badTime:'Choose the time the tip was received.',fail:'Could not save the tip entry',noPermission:'Please sign in with an active Owner or Staff account.'},
 th:{nav:'เงินทิป Dino Meet & Greet',title:'Dino Meet & Greet · บันทึกเงินทิป',desc:'บันทึกเงินทิปได้สูงสุด 5 ครั้งต่อวัน และใช้ข้อมูลร่วมกันระหว่าง Owner และ Staff',date:'วันที่',time:'เวลาที่ได้รับ',amount:'จำนวนเงินทิป (บาท)',add:'＋ เพิ่มรายการ',daily:'ยอดรวมรายวัน',monthly:'ยอดรวมรายเดือน',entries:'รายการในเดือนนี้',left:'ครั้งที่เหลือวันนี้',empty:'ยังไม่มีรายการเงินทิปในเดือนนี้',staff:'บันทึกโดย',slot:'ครั้งที่',save:'บันทึก',owner:'จัดการโดย Owner',staffLock:'Staff เพิ่มรายการได้เท่านั้น ไม่สามารถแก้ไขหรือลบได้',loading:'กำลังโหลดข้อมูล…',error:'โหลดข้อมูลไม่สำเร็จ',saved:'บันทึกเงินทิปแล้ว',deleted:'ลบรายการแล้ว',updated:'แก้ไขรายการแล้ว',edit:'แก้ไข',delete:'ลบ',back:'กลับ',todayOnly:'Staff บันทึกได้เฉพาะวันนี้',limit:'วันนี้ครบ 5 รายการแล้ว',confirmDelete:'ยืนยันลบรายการนี้ถาวรหรือไม่',badAmount:'กรุณากรอกจำนวนเงินตั้งแต่ 0 บาทขึ้นไป',report:'บันทึก / แชร์รูป Report',reportTitle:'Dino Meet & Greet · รายงานเงินทิป',reportTotal:'ยอดรวมเงินทิป',reportEntries:'จำนวนรายการ',reportPage:'หน้า',reportGenerated:'สร้างเมื่อ',badTime:'กรุณาเลือกเวลาที่ได้รับเงิน',fail:'บันทึกไม่สำเร็จ',noPermission:'กรุณาเข้าสู่ระบบด้วยบัญชี Owner หรือ Staff ที่ใช้งานได้'},
 my:{nav:'Dino Meet & Greet မုန့်ဖိုး',title:'Dino Meet & Greet · နေ့စဉ် မုန့်ဖိုးစာရင်း',desc:'တစ်နေ့လျှင် အများဆုံး ၅ ကြိမ် ထည့်နိုင်ပြီး Owner နှင့် Staff အားလုံး မျှဝေကြည့်နိုင်သည်။',date:'ရက်စွဲ',time:'ရရှိသည့်အချိန်',amount:'မုန့်ဖိုးပမာဏ (ဘတ်)',add:'＋ မုန့်ဖိုးထည့်ရန်',daily:'တစ်နေ့တာ စုစုပေါင်း',monthly:'တစ်လတာ စုစုပေါင်း',entries:'ယခုလ စာရင်း',left:'ယနေ့ ကျန်ရှိသည့်အကြိမ်',empty:'ဤလအတွက် မုန့်ဖိုးစာရင်း မရှိသေးပါ။',staff:'ထည့်သွင်းသူ',slot:'အကြိမ်',save:'သိမ်းမည်',owner:'Owner စီမံခန့်ခွဲမှု',staffLock:'Staff သည် စာရင်းအသစ်ထည့်နိုင်သော်လည်း ပြင်ဆင်/ဖျက်ခွင့်မရှိပါ။',loading:'မျှဝေထားသော မုန့်ဖိုးစာရင်းကို ဖတ်နေသည်…',error:'စာရင်းဖတ်၍မရပါ',saved:'မုန့်ဖိုးစာရင်း သိမ်းပြီးပါပြီ။',deleted:'စာရင်းဖျက်ပြီးပါပြီ။',updated:'စာရင်းပြင်ပြီးပါပြီ။',edit:'ပြင်ရန်',delete:'ဖျက်ရန်',back:'နောက်သို့',todayOnly:'Staff သည် ယနေ့ရက်စွဲအတွက်သာ ထည့်နိုင်ပါသည်။',limit:'တစ်နေ့လျှင် ၅ ကြိမ် ပြည့်သွားပါပြီ။',confirmDelete:'ဤမုန့်ဖိုးစာရင်းကို အပြီးဖျက်မှာ သေချာပါသလား။',badAmount:'သုည သို့မဟုတ် သုညထက်ကြီးသော ငွေပမာဏ ထည့်ပါ။',report:'Report ပုံ သိမ်းရန် / မျှဝေရန်',reportTitle:'Dino Meet & Greet · မုန့်ဖိုး Report',reportTotal:'မုန့်ဖိုး စုစုပေါင်း',reportEntries:'စာရင်းအရေအတွက်',reportPage:'စာမျက်နှာ',reportGenerated:'ထုတ်ယူချိန်',badTime:'မုန့်ဖိုးရရှိသည့်အချိန်ကို ရွေးပါ။',fail:'မုန့်ဖိုးစာရင်း သိမ်း၍မရပါ',noPermission:'အသုံးပြုခွင့်ရှိသော Owner သို့မဟုတ် Staff ဖြင့် Login ဝင်ပါ။'}
};
const text=key=>(copy[lang]||copy.en)[key]||copy.en[key]||key;
const bangkokToday=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const m=Object.fromEntries(p.map(x=>[x.type,x.value]));return m.year+'-'+m.month+'-'+m.day};
const money=value=>'฿'+Number(value||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
let selectedDate=bangkokToday(),selectedMonth=selectedDate.slice(0,7),tipRows=[],loading=false;
const isOwner=()=>currentRole==='owner';
const fmtDate=value=>{try{return new Date(value+'T00:00:00+07:00').toLocaleDateString(lang==='my'?'my-MM':lang==='th'?'th-TH':'en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Bangkok'})}catch(_){return value}};
const fmtTime=value=>String(value||'').slice(0,5);
const ask=async(title,value)=>window.PDKDialog?.prompt?await window.PDKDialog.prompt(title,value):window.prompt(title,value);
const confirm=async message=>window.PDKDialog?.confirm?await window.PDKDialog.confirm(message,'Confirm'):window.confirm(message);
function navRenderWithTips(){
 if(!currentUser||!['owner','staff'].includes(currentRole))return;
 const makeGroup=()=>{const group=document.createElement('section');group.className='pdk-nav-group';group.dataset.dinoTipsNavGroup='1';group.innerHTML='<div class="pdk-nav-group-title">DINO MEET & GREET</div><button type="button" data-page="dinotips"></button>';const button=group.querySelector('[data-page="dinotips"]');button.className=page===PAGE_ID?'active':'';button.textContent='🦖 '+text('nav');if(currentRole==='staff')button.onclick=()=>go(PAGE_ID);return group};
 const nav=document.getElementById('nav');
 if(nav&&currentRole==='owner'){nav.querySelector('[data-dino-tips-nav-group]')?.remove();const group=makeGroup();const logout=nav.querySelector('#staffLogout');nav.insertBefore(group,logout||null)}
 if(currentRole==='owner'){
  const moreNav=document.getElementById('pdkOwnerMobileMoreNav');
  if(moreNav){moreNav.querySelector('[data-dino-tips-more-group]')?.remove();const group=makeGroup();group.dataset.dinoTipsMoreGroup='1';group.className='pdk-more-group-wrap';const title=group.querySelector('.pdk-nav-group-title');if(title)title.className='pdk-more-group';const button=group.querySelector('button[data-page="dinotips"]');button.className=page===PAGE_ID?'active':'';button.innerHTML='<span class="pdk-more-item-icon" aria-hidden="true">🦖</span><span class="pdk-more-item-label">'+esc(text('nav'))+'</span>';moreNav.appendChild(group)}
 }
}
const oldNavRender=navRender;
navRender=function(){oldNavRender();navRenderWithTips()};
if(typeof renderOwnerMobileTabs==='function'){const oldRenderOwnerMobileTabs=renderOwnerMobileTabs;renderOwnerMobileTabs=function(){oldRenderOwnerMobileTabs();navRenderWithTips()}}
const oldGo=go;
go=function(next){if(next===PAGE_ID){if(!currentUser||!['owner','staff'].includes(currentRole)){alert(text('noPermission'));return}page=PAGE_ID;const root=document.getElementById('pageContent');if(root)delete root.dataset.uiPage;document.getElementById('side')?.classList.remove('open');document.getElementById('shade')?.classList.remove('open');render();return}return oldGo(next)};
async function loadRows(showLoading=true){
 const root=document.getElementById('pageContent');if(!root||page!==PAGE_ID||!currentUser)return;
 if(showLoading){const host=root.querySelector('#dinoTipsRows');if(host)host.innerHTML='<p class="subtle">'+text('loading')+'</p>'}
 const start=selectedMonth+'-01';const [yy,mm]=selectedMonth.split('-').map(Number);const next=new Date(Date.UTC(yy,mm,1)).toISOString().slice(0,10);
 const {data,error}=await sb.from('dino_meet_greet_tips').select('id,business_date,entry_no,received_at,amount,created_by,created_by_name,created_by_staff_id,created_at').gte('business_date',start).lt('business_date',next).order('business_date',{ascending:false}).order('entry_no',{ascending:true});
 if(page!==PAGE_ID)return;
 if(error){const host=root.querySelector('#dinoTipsRows');if(host)host.innerHTML='<p class="subtle" style="color:#ff9aa9">'+text('error')+': '+esc(error.message)+'</p>';return}
 tipRows=Array.isArray(data)?data:[];
 drawRows();
}
function drawRows(){
 const root=document.getElementById('pageContent');if(!root||page!==PAGE_ID)return;
 const daily=tipRows.filter(r=>r.business_date===selectedDate),dailyTotal=daily.reduce((s,r)=>s+Number(r.amount||0),0),monthTotal=tipRows.reduce((s,r)=>s+Number(r.amount||0),0);
 const dailyKpi=root.querySelector('#dinoTipsDaily'),monthKpi=root.querySelector('#dinoTipsMonthly'),count=root.querySelector('#dinoTipsCount'),remaining=root.querySelector('#dinoTipsRemaining'),host=root.querySelector('#dinoTipsRows');
 if(dailyKpi)dailyKpi.textContent=money(dailyTotal);if(monthKpi)monthKpi.textContent=money(monthTotal);if(count)count.textContent=String(tipRows.length);if(remaining)remaining.textContent=String(Math.max(0,5-daily.length));
 if(!host)return;
 if(!tipRows.length){host.innerHTML='<div class="dino-tips-empty">'+text('empty')+'</div>';return}
 host.innerHTML=tipRows.map(row=>'<article class="dino-tip-row"><div class="dino-tip-main"><div class="dino-tip-date">'+fmtDate(row.business_date)+' · '+fmtTime(row.received_at)+'</div><div class="dino-tip-meta">#'+esc(row.entry_no)+' · '+text('staff')+': '+esc(row.created_by_name||'Staff')+(row.created_by_staff_id?' ('+esc(row.created_by_staff_id)+')':'')+'</div></div><strong class="dino-tip-amount">'+money(row.amount)+'</strong>'+(isOwner()?'<div class="dino-tip-actions"><button type="button" data-tip-edit="'+esc(row.id)+'">'+text('edit')+'</button><button type="button" class="danger" data-tip-delete="'+esc(row.id)+'">'+text('delete')+'</button></div>':'')+'</article>').join('');
 host.querySelectorAll('[data-tip-edit]').forEach(button=>button.onclick=()=>editRow(button.dataset.tipEdit));
 host.querySelectorAll('[data-tip-delete]').forEach(button=>button.onclick=()=>deleteRow(button.dataset.tipDelete));
}
async function editRow(id){
 if(!isOwner())return;const row=tipRows.find(x=>x.id===id);if(!row)return;
 const time=await ask('Received time (HH:MM)',fmtTime(row.received_at));if(time===null)return;
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time).trim())){alert(text('badTime'));return}
 const amount=await ask('Tip amount (THB)',String(row.amount));if(amount===null)return;
 const numeric=Number(amount);if(!String(amount??'').trim()||!Number.isFinite(numeric)||numeric<0){alert(text('badAmount'));return}
 const {data,error}=await sb.from('dino_meet_greet_tips').update({received_at:String(time).trim()+':00',amount:numeric,updated_by:currentUser.id}).eq('id',id).select('id').maybeSingle();
 if(error||!data){alert(text('fail')+': '+(error?.message||'Permission denied'));return}
 alert(text('updated'));await loadRows(false);
}
async function deleteRow(id){
 if(!isOwner())return;if(!(await confirm(text('confirmDelete'))))return;
 const {data,error}=await sb.from('dino_meet_greet_tips').delete().eq('id',id).select('id').maybeSingle();
 if(error||!data){alert(text('fail')+': '+(error?.message||'Permission denied'));return}
 alert(text('deleted'));await loadRows(false);
}
async function exportReportImage(){
 const rows=[...tipRows].sort((a,b)=>String(a.business_date).localeCompare(String(b.business_date))||Number(a.entry_no)-Number(b.entry_no));
 if(!rows.length){alert(text('empty'));return}
 const pages=[];for(let i=0;i<rows.length;i+=18)pages.push(rows.slice(i,i+18));
 const files=[];const total=rows.reduce((sum,row)=>sum+Number(row.amount||0),0);
 const reportHeader=new Image();reportHeader.src='/file_000000002a408207ab0d9bef49f92c89.png';
 try{await reportHeader.decode()}catch(_){throw new Error('Report header image could not be loaded')}
 for(let pageIndex=0;pageIndex<pages.length;pageIndex++){
  const pageRows=pages[pageIndex],width=1200,rowHeight=76,top=430,height=top+pageRows.length*rowHeight+95;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
  ctx.fillStyle='#07172b';ctx.fillRect(0,0,width,height);
  const gradient=ctx.createLinearGradient(0,0,width,top);gradient.addColorStop(0,'#173d5d');gradient.addColorStop(1,'#0b2138');ctx.fillStyle=gradient;ctx.fillRect(0,0,width,top);
  ctx.save();ctx.beginPath();ctx.roundRect(40,24,width-80,245,18);ctx.clip();ctx.drawImage(reportHeader,40,24,width-80,245);ctx.restore();
  ctx.fillStyle='#f4ca70';ctx.font='bold 28px system-ui, sans-serif';ctx.textAlign='left';ctx.fillText(text('reportTitle'),56,315);
  ctx.fillStyle='#dce8f4';ctx.font='24px system-ui, sans-serif';ctx.fillText(selectedMonth,56,355);
  ctx.fillStyle='#f4ca70';ctx.font='bold 27px system-ui, sans-serif';ctx.fillText(text('reportTotal')+': '+money(total),56,395);
  ctx.fillStyle='#dce8f4';ctx.font='21px system-ui, sans-serif';ctx.fillText(text('reportEntries')+': '+rows.length+'     '+text('reportPage')+' '+(pageIndex+1)+'/'+pages.length,600,395);
  ctx.fillStyle='#a8bad0';ctx.font='17px system-ui, sans-serif';ctx.fillText(text('reportGenerated')+': '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'}).format(new Date()),56,420);
  ctx.fillStyle='#1a3a55';ctx.fillRect(40,top-35,width-80,52);ctx.fillStyle='#f4ca70';ctx.font='bold 20px system-ui, sans-serif';ctx.fillText('# / '+text('date')+' · '+text('time'),58,top);
  ctx.textAlign='right';ctx.fillText(text('amount'),width-58,top);ctx.textAlign='left';
  pageRows.forEach((row,index)=>{const y=top+34+index*rowHeight;if(index%2===0){ctx.fillStyle='#102943';ctx.fillRect(40,y,width-80,rowHeight)}ctx.fillStyle='#f4f7fb';ctx.font='bold 22px system-ui, sans-serif';ctx.fillText('#'+row.entry_no+'  '+fmtDate(row.business_date)+' · '+fmtTime(row.received_at),58,y+30);ctx.fillStyle='#a8bad0';ctx.font='18px system-ui, sans-serif';ctx.fillText(text('staff')+': '+String(row.created_by_name||'Staff')+(row.created_by_staff_id?' ('+row.created_by_staff_id+')':''),58,y+57);ctx.fillStyle='#f4ca70';ctx.font='bold 24px system-ui, sans-serif';ctx.textAlign='right';ctx.fillText(money(row.amount),width-58,y+45);ctx.textAlign='left'});
  ctx.fillStyle='#a8bad0';ctx.font='16px system-ui, sans-serif';ctx.fillText('Pattaya Dinosaur Kingdom · Dino Meet & Greet',56,height-28);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('Could not create report image');
  files.push(new File([blob],'Dino-Meet-Greet-Tips-'+selectedMonth+'-'+(pageIndex+1)+'.png',{type:'image/png'}));
 }
 if(navigator.share&&navigator.canShare?.({files})){try{await navigator.share({files,title:text('reportTitle'),text:selectedMonth})}catch(error){if(error?.name!=='AbortError')throw error}}
 else{for(const file of files){const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}}
}
function renderPage(){
 const root=document.getElementById('pageContent');if(!root)return;
 root.dataset.uiPage=PAGE_ID;
 const today=bangkokToday(),now=new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hour12:false});
 if(!selectedDate)selectedDate=today;if(!selectedMonth)selectedMonth=selectedDate.slice(0,7);
 const staff=isOwner()===false;
 root.innerHTML='<style>'+
 '#pageContent[data-ui-page="dinotips"]{display:grid;gap:9px;min-width:0}'+
 '#pageContent[data-ui-page="dinotips"]>.panel{padding:12px;border-radius:15px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tips-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:9px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tips-heading h2{font-size:clamp(16px,3.6vw,20px);line-height:1.2;margin:0;color:var(--gold)}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tips-heading p{font-size:11px;line-height:1.35;margin:3px 0 0}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-kpi{padding:9px 10px;border:1px solid var(--line);border-radius:12px;background:linear-gradient(145deg,rgba(23,64,94,.88),rgba(8,29,49,.96));min-width:0}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-kpi span{display:block;color:var(--muted);font-size:11px;line-height:1.25}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-kpi strong{display:block;color:var(--gold);font-size:clamp(17px,4vw,22px);line-height:1.15;margin-top:4px;overflow-wrap:anywhere}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-summary{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:7px;font-size:11px;color:var(--muted)}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-summary b{color:var(--text)}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;align-items:end}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-form label{display:block;min-width:0;margin:0;font-size:11px;line-height:1.25;color:var(--muted)}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-form input{display:block;width:100%;min-width:0;min-height:38px;height:38px;margin-top:4px;padding:7px 9px;border-radius:10px;font-size:14px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-form .wide{grid-column:1/-1}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-form button{width:100%;min-height:38px;padding:8px 10px;border-radius:10px;font-size:13px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-permission{font-size:10px;line-height:1.3;color:var(--muted);margin:5px 0 0}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-list-head h3{font-size:14px;margin:0;color:var(--gold)}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-report{width:100%;min-height:38px;margin:4px 0 8px;padding:8px 10px;border-radius:10px;font-size:12px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-list-head label{margin:0;width:132px;flex:0 0 132px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-list-head input{height:34px;min-height:34px;padding:5px 7px;font-size:12px;border-radius:9px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-row{display:flex;align-items:center;gap:8px;padding:8px 2px;border-bottom:1px solid var(--line);min-width:0}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-row:last-child{border-bottom:0}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-main{flex:1;min-width:0}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-date{font-weight:750;color:var(--text);font-size:12px;line-height:1.25}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-meta{font-size:10px;color:var(--muted);margin-top:2px;overflow-wrap:anywhere;line-height:1.25}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-amount{color:var(--gold);white-space:nowrap;font-size:13px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-actions{display:flex;gap:4px;flex:0 0 auto}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-actions button{padding:5px 7px;font-size:10px;line-height:1.2;min-height:29px;border-radius:8px}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tip-actions .danger{background:linear-gradient(135deg,#c53a63,#7f1c3a)}'+
 '#pageContent[data-ui-page="dinotips"] .dino-tips-empty{padding:18px 10px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:11px;font-size:12px}'+
 '@media(min-width:640px){#pageContent[data-ui-page="dinotips"] .dino-tip-form{grid-template-columns:1fr 1fr 1.2fr 1fr}#pageContent[data-ui-page="dinotips"] .dino-tip-form .wide{grid-column:auto}#pageContent[data-ui-page="dinotips"] .dino-tip-form .permission{grid-column:1/-1}#pageContent[data-ui-page="dinotips"] .dino-tip-kpi{padding:10px 13px}}'+
 '@media(max-width:380px){#pageContent[data-ui-page="dinotips"]>.panel{padding:10px}#pageContent[data-ui-page="dinotips"] .dino-tip-actions button{padding:5px;font-size:9px}#pageContent[data-ui-page="dinotips"] .dino-tip-amount{font-size:12px}}'+
 '</style>'+
 '<section class="panel"><div class="dino-tips-heading"><div><h2>🦖 '+text('title')+'</h2><p class="subtle">'+text('desc')+'</p></div></div>'+
 '<div class="dino-tip-kpis"><div class="dino-tip-kpi"><span>'+text('daily')+' · '+fmtDate(selectedDate)+'</span><strong id="dinoTipsDaily">฿0.00</strong></div><div class="dino-tip-kpi"><span>'+text('monthly')+' · '+esc(selectedMonth)+'</span><strong id="dinoTipsMonthly">฿0.00</strong></div></div>'+
 '<div class="dino-tip-summary"><span>'+text('entries')+': <b id="dinoTipsCount">0</b></span><span>'+text('left')+': <b id="dinoTipsRemaining">5</b>/5</span></div></section>'+
 '<section class="panel"><form id="dinoTipsForm" class="dino-tip-form">'+
 '<label>'+text('date')+'<input id="dinoTipsDate" type="date" value="'+esc(selectedDate)+'" '+(staff?'readonly':'')+'></label>'+
 '<label>'+text('time')+'<input id="dinoTipsTime" type="time" value="'+esc(now)+'" required></label>'+
 '<label class="wide">'+text('amount')+'<input id="dinoTipsAmount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="100.00" required></label>'+
 '<div class="wide"><button type="submit" class="gold" id="dinoTipsSubmit">'+text('add')+'</button></div>'+
 '<p class="dino-tip-permission permission wide">'+(staff?text('staffLock'):text('owner'))+'</p></form></section>'+
 '<section class="panel"><div class="dino-tip-list-head"><h3>'+text('entries')+'</h3><label><input id="dinoTipsMonth" type="month" value="'+esc(selectedMonth)+'"></label></div><button type="button" class="blue dino-tip-report" id="dinoTipsExport">▧ '+text('report')+'</button><div id="dinoTipsRows"><p class="subtle">'+text('loading')+'</p></div></section>';
 const dateEl=root.querySelector('#dinoTipsDate'),monthEl=root.querySelector('#dinoTipsMonth');
 root.querySelector('#dinoTipsExport').onclick=async()=>{const button=root.querySelector('#dinoTipsExport');if(button.disabled)return;button.disabled=true;const label=button.textContent;button.textContent='…';try{await exportReportImage()}catch(error){alert(text('fail')+': '+(error?.message||error))}finally{button.disabled=false;button.textContent=label}};
 dateEl.onchange=()=>{if(!dateEl.value)return;selectedDate=dateEl.value;selectedMonth=selectedDate.slice(0,7);monthEl.value=selectedMonth;loadRows(true)};
 monthEl.onchange=()=>{if(!monthEl.value)return;selectedMonth=monthEl.value;loadRows(true)};
 root.querySelector('#dinoTipsForm').onsubmit=async event=>{
  event.preventDefault();const button=root.querySelector('#dinoTipsSubmit');if(button.disabled)return;
  const date=dateEl.value,time=root.querySelector('#dinoTipsTime').value,amountRaw=root.querySelector('#dinoTipsAmount').value,amount=Number(amountRaw);
  if(!time){alert(text('badTime'));return}if(!amountRaw.trim()||!Number.isFinite(amount)||amount<0){alert(text('badAmount'));return}
  if(staff&&date!==today){alert(text('todayOnly'));return}
  if(tipRows.filter(r=>r.business_date===date).length>=5){alert(text('limit'));return}
  button.disabled=true;button.textContent='Saving…';
  try{
   const {data,error}=await sb.from('dino_meet_greet_tips').insert({business_date:date,received_at:time+':00',amount,created_by:currentUser.id}).select('id').single();
   if(error)throw error;
   selectedDate=date;selectedMonth=date.slice(0,7);monthEl.value=selectedMonth;root.querySelector('#dinoTipsAmount').value='';
   alert(text('saved'));await loadRows(false);
  }catch(error){alert(text('fail')+': '+(error?.message||error))}
  finally{button.disabled=false;button.textContent=text('add')}
 };
 loadRows(true);
}
const oldRender=render;
render=function(force){if(page===PAGE_ID){navRender();const title=document.getElementById('pageTitle');if(title)title.textContent=text('nav');const language=document.getElementById('language');if(language)language.value=lang;const stats=document.getElementById('stats');if(stats)stats.style.display='none';renderPage();return}return oldRender(force)};
window.addEventListener('focus',()=>{if(page===PAGE_ID)loadRows(false)});
document.addEventListener('visibilitychange',()=>{if(page===PAGE_ID&&document.visibilityState==='visible')loadRows(false)});
if(window.__PDK_DINO_TIPS_TIMER)clearInterval(window.__PDK_DINO_TIPS_TIMER);
window.__PDK_DINO_TIPS_TIMER=setInterval(()=>{if(page===PAGE_ID&&document.visibilityState==='visible')loadRows(false)},30000);
 if(!window.__PDK_DINO_TIPS_CHANNEL){
  const channel=sb.channel('pdk-dino-meet-greet-tips-live')
   .on('postgres_changes',{event:'*',schema:'public',table:'dino_meet_greet_tips'},()=>{
    if(page!==PAGE_ID||document.visibilityState!=='visible')return;
    clearTimeout(window.__PDK_DINO_TIPS_REFRESH);
    window.__PDK_DINO_TIPS_REFRESH=setTimeout(()=>loadRows(false),120);
   })
   .subscribe();
  window.__PDK_DINO_TIPS_CHANNEL=channel;
 }

})();