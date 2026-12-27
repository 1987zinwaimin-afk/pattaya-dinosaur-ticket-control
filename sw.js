const CACHE_NAME='dino-staff-shell-v39';
const APP_SHELL=['/staff-manifest.json','/notification-logo.svg','/staff-offline.html'];
// v34: activates the latest production app shell and clears older shell caches.
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dino-staff-shell-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET')return;
 const url=new URL(req.url);if(url.origin!==self.location.origin)return;
 if(url.pathname==='/staff.html'&&req.mode==='navigate'){
  event.respondWith(fetch(new Request(req,{cache:'no-cache'})).catch(()=>caches.match('/staff-offline.html').then(hit=>hit||Response.error())));
  return;
 }
 if(req.mode==='navigate'||url.pathname==='/staff-manifest.json'){
  event.respondWith(fetch(new Request(req,{cache:'no-cache'})).then(response=>{if(response.ok&&url.pathname!=='/staff.html'){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(req,copy))}return response}).catch(()=>caches.match(req).then(hit=>hit||caches.match('/staff-manifest.json'))));
 }
});
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let data={};
  try{data=event.data?event.data.json():{}}
  catch(_){try{data={body:event.data?event.data.text():'A staff member activity was recorded.'}}catch(__){}}
  let title=data.title||(data.event_type==='emergency_alarm'?'🚨 Alarm':data.event_type==='chat_message'?'💬 Team Chat':'Pattaya Dinosaur Kingdom');
  if(data.event_type==='chat_message'){
   // Match the Android emergency-alert card hierarchy: app name, event label, sender and message.
   title='Pattaya Dinosaur Kingdom';
  }
  if(data.event_type==='chat_message'){
   try{
    const openClients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const appClient of openClients){
     const path=new URL(appClient.url).pathname;
     const isOwnerApp=path==='/'||path.endsWith('/index.html');
     const isNormalStaffApp=path.endsWith('/staff.html');
     if(isOwnerApp||isNormalStaffApp)appClient.postMessage({type:'STAFF_CHAT_MESSAGE_VOICE',event_type:'chat_message',sender_name:data.sender_name||'Team member',body:data.body||'New message'});
    }
   }catch(voiceError){console.warn('Could not relay Team Chat notification to open app:',voiceError)}
  }
  if(data.event_type==='emergency_alarm'||data.event_type==='pdk_alarm'){
   try{
    const openClients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const appClient of openClients){
     const path=new URL(appClient.url).pathname;
     const isOwnerApp=path==='/'||path.endsWith('/index.html');
     const isNormalStaffApp=path.endsWith('/staff.html');
     if(isOwnerApp||isNormalStaffApp){
      if(data.event_type==='emergency_alarm')appClient.postMessage({type:'STAFF_EMERGENCY_VOICE',event_type:'emergency_alarm',body:options.body});
      appClient.postMessage({type:'PDK_ALARM_OPEN',event_type:data.event_type,alarm_id:data.alarm_id||null,body:data.body||''});
     }
    }
   }catch(voiceError){console.warn('Could not relay Alarm Centre notification to Owner/Normal Staff pages:',voiceError)}
  }
  try{await self.registration.showNotification(title,options)}
  catch(error){console.error('Could not display staff activity push notification:',error)}
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const data=event.notification.data||{};
 const isEmergency=data.event_type==='emergency_alarm'||data.event_type==='pdk_alarm';
 const isAck=event.action==='ack'&&data.alarm_id;
 const isStaffOrigin=self.location.hostname==='pattaya-dinosaur-ticket-control.vercel.app';
 const isChat=data.event_type==='chat_message';
 const isStaffRestored=data.event_type==='staff_site_reopened';
 const baseTarget=(data.url||self.location.origin+'/');
 const target=isAck?(baseTarget+(baseTarget.includes('?')?'&':'?')+'pdk_alarm_ack='+encodeURIComponent(data.alarm_id)):(isChat||isStaffRestored?self.location.origin+'/staff.html':baseTarget);
 event.waitUntil((async()=>{
  const clientsList=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clientsList){
   if('focus'in client){
    try{await client.focus();if('navigate'in client)await client.navigate(target);return}catch(_){}
   }
  }
  if(self.clients.openWindow)await self.clients.openWindow(target);
 })());
});
