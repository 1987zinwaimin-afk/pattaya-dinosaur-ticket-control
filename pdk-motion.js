/* PDK Motion v3 — press, ripple and page-change effects for Owner and Staff. No data or logic changes. */
(function(){
  'use strict';
  if(window.__pdkMotion)return;window.__pdkMotion=true;
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const SEL='button,[role="button"],input[type="button"],input[type="submit"]';
  let pressed=null;
  function find(target){
    const el=target&&target.closest&&target.closest(SEL);
    return el&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'?el:null;
  }
  function ripple(el,x,y){
    const r=el.getBoundingClientRect();if(!r.width||!r.height)return;
    const host=document.createElement('span'),wave=document.createElement('i');
    host.className='pdk-ripple';host.setAttribute('aria-hidden','true');
    Object.assign(host.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',borderRadius:getComputedStyle(el).borderRadius});
    const size=Math.hypot(r.width,r.height)*2;
    Object.assign(wave.style,{width:size+'px',height:size+'px',left:(x-r.left-size/2)+'px',top:(y-r.top-size/2)+'px'});
    host.appendChild(wave);document.body.appendChild(host);
    setTimeout(()=>host.remove(),600);
  }
  function release(pop){
    const el=pressed;pressed=null;if(!el)return;
    el.classList.remove('pdk-pressed');
    if(!pop)return;
    el.classList.remove('pdk-pop');void el.offsetWidth;el.classList.add('pdk-pop');
    setTimeout(()=>el.classList.remove('pdk-pop'),450);
  }
  document.addEventListener('pointerdown',e=>{
    if(reduce.matches||e.button>0)return;
    const el=find(e.target);if(!el)return;
    pressed=el;el.classList.add('pdk-pressed');ripple(el,e.clientX,e.clientY);
  },{capture:true,passive:true});
  document.addEventListener('pointerup',()=>release(true),{capture:true,passive:true});
  document.addEventListener('pointercancel',()=>release(false),{capture:true,passive:true});
  document.addEventListener('click',e=>{
    const nav=!reduce.matches&&e.target.closest&&e.target.closest('[data-page]');
    if(!nav)return;
    /* Team Chat re-renders on sync, so animate it only right after it is opened. */
    if(nav.dataset.page==='chat'){
      const root=document.documentElement;root.classList.add('pdk-chat-opening');
      setTimeout(()=>root.classList.remove('pdk-chat-opening'),700);
    }
    const page=document.getElementById('pageContent');if(!page)return;
    setTimeout(()=>{
      page.classList.remove('pdk-page-in');void page.offsetWidth;page.classList.add('pdk-page-in');
      setTimeout(()=>page.classList.remove('pdk-page-in'),650);
    },0);
  },true);
})();
