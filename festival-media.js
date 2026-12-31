/* Pattaya Dinosaur Kingdom — annual festival calendar + private festival video manager.
 * Additive module. Existing authentication, ticketing and sales code is not modified.
 */
(function () {
  'use strict';

  const BUCKET = 'festival-videos';
  const MAX_BYTES = 500 * 1024 * 1024; // Maximum original file size.
  const STORAGE_LIMIT_BYTES = 50 * 1024 * 1024; // Current Free Storage bucket limit.
  const TZ = 'Asia/Bangkok';
  let ffmpegLoaderPromise = null;
  let ffmpegInstance = null;

  async function loadVideoCompressor() {
    if (ffmpegInstance) return ffmpegInstance;
    if (ffmpegLoaderPromise) return ffmpegLoaderPromise;
    ffmpegLoaderPromise = (async () => {
      if (!window.FFmpegWASM?.FFmpeg) {
        await new Promise((resolve,reject) => {
          // Remove a stale or previously failed loader. Reusing a script whose
          // load event already fired can leave this promise pending forever.
          document.querySelectorAll('script[data-pdk-ffmpeg-wasm]').forEach(node=>node.remove());
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/umd/ffmpeg.js';
          script.dataset.pdkFfmpegWasm = '1';
          script.onload = () => window.FFmpegWASM?.FFmpeg ? resolve() : reject(new Error('Video compressor did not initialize.'));
          script.onerror = () => reject(new Error('Could not load the free video compression engine.'));
          document.head.appendChild(script);
        });
      }
      const ffmpeg = new window.FFmpegWASM.FFmpeg();
      ffmpeg.on('progress',({progress})=>window.__pdkFfmpegProgressCallback?.(progress));
      const baseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd';
      const toBlobURL = async (url,type) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error('Could not download the video compression engine.');
        return URL.createObjectURL(new Blob([await response.arrayBuffer()],{type}));
      };
      const [coreURL,wasmURL] = await Promise.all([
        toBlobURL(baseURL+'/ffmpeg-core.js','text/javascript'),
        toBlobURL(baseURL+'/ffmpeg-core.wasm','application/wasm')
      ]);
      await ffmpeg.load({coreURL,wasmURL});
      ffmpegInstance = ffmpeg;
      return ffmpeg;
    })();
    try { return await ffmpegLoaderPromise; }
    catch (error) { ffmpegLoaderPromise = null; throw error; }
  }

  async function compressVideoForStorage(file,onProgress) {
    const ffmpeg = await loadVideoCompressor();
    const extension = (file.name.match(/\.([^.]+)$/)?.[1] || 'mp4').toLowerCase();
    const inputName = 'pdk-input-'+Date.now()+'.'+extension;
    const outputName = 'pdk-compressed-'+Date.now()+'.mp4';
    const profiles = [
      {width:1920,crf:22,audio:'128k'},
      {width:1280,crf:25,audio:'96k'},
      {width:960,crf:28,audio:'64k'}
    ];
    try {
      await ffmpeg.writeFile(inputName,new Uint8Array(await file.arrayBuffer()));
      for (let index=0; index<profiles.length; index++) {
        const profile = profiles[index];
        window.__pdkFfmpegProgressCallback = progress => {
          if (typeof onProgress === 'function') onProgress((index+Math.max(0,Math.min(1,Number(progress)||0)))/profiles.length);
        };
        const code = await ffmpeg.exec([
          '-y','-i',inputName,
          '-vf',"scale=w='min("+profile.width+",iw)':h=-2",
          '-c:v','libx264','-preset','veryfast','-crf',String(profile.crf),
          '-c:a','aac','-b:a',profile.audio,'-movflags','+faststart',
          outputName
        ]);
        if (code !== 0) throw new Error('Video compression failed. Please choose another MP4, WebM or MOV file.');
        const data = await ffmpeg.readFile(outputName);
        if (data.byteLength <= STORAGE_LIMIT_BYTES-256*1024) {
          const buffer = data.slice().buffer;
          const name = file.name.replace(/\.[^.]+$/,'')+'.mp4';
          return new File([buffer],name,{type:'video/mp4',lastModified:file.lastModified||Date.now()});
        }
        await ffmpeg.deleteFile(outputName).catch(()=>{});
      }
      throw new Error('This video is still larger than the 50 MB Free Storage limit after compression. Please choose a shorter video.');
    } finally {
      window.__pdkFfmpegProgressCallback = null;
      await ffmpeg.deleteFile(inputName).catch(()=>{});
      await ffmpeg.deleteFile(outputName).catch(()=>{});
      if (typeof ffmpeg.terminate === 'function') ffmpeg.terminate();
      ffmpegInstance = null;
      ffmpegLoaderPromise = null;
    }
  }
  // Owner explicitly approved Preview testing against the currently configured
  // Supabase backend. Preview writes therefore affect the shared live database.
  const isPreviewEnvironment = () => false;
  const signedUrlCache = new Map();
  const activeMediaCache = new Map();
  let mediaRows = [];
  let seed2027 = [];
  let lastCalendarYear = null;
  let calendarViewYear = null;
  let lastMediaFetch = 0;
  let busy = false;
  let authReadyPoll = null;

  // Warm the Supabase API and Storage connections while the saved login session
  // is being restored, so the first Date & Time video request avoids DNS/TLS setup.
  function warmMediaConnections() {
    [
      'https://tlefnqzpilajeuyysujb.supabase.co',
      'https://tlefnqzpilajeuyysujb.storage.supabase.co'
    ].forEach(origin => {
      if (document.querySelector('link[data-pdk-media-preconnect="' + origin + '"]')) return;
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = origin;
      link.crossOrigin = 'anonymous';
      link.dataset.pdkMediaPreconnect = origin;
      document.head.appendChild(link);
    });
  }

  // The main page starts restoring its Supabase session before this module is
  // loaded. Its INITIAL_SESSION event can therefore be missed here. Poll briefly
  // for the already-authorized currentUser instead of waiting for the 15s refresh.
  function syncWhenAuthenticated() {
    if (authReadyPoll) {
      clearInterval(authReadyPoll);
      authReadyPoll = null;
    }
    let attempts = 0;
    const check = () => {
      if (currentUser && sb) {
        if (authReadyPoll) {
          clearInterval(authReadyPoll);
          authReadyPoll = null;
        }
        requestAnimationFrame(() => syncDateTimeVideo(true));
        return;
      }
      attempts += 1;
      if (attempts >= 120 && authReadyPoll) {
        clearInterval(authReadyPoll);
        authReadyPoll = null;
      }
    };
    check();
    if (!currentUser || !sb) authReadyPoll = setInterval(check, 100);
  }

  const t = (en, my) => (typeof lang !== 'undefined' && lang === 'my' ? my : en);
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
  const bangkokParts = date => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year:'numeric', month:'2-digit', day:'2-digit'
    }).formatToParts(date || new Date());
    const get = k => parts.find(p => p.type === k)?.value || '';
    return { year:Number(get('year')), month:Number(get('month')), day:Number(get('day')),
      key:get('year')+'-'+get('month')+'-'+get('day') };
  };
  const today = () => bangkokParts(new Date());
  const makeEvent = (date,title,desc,kind,theme,icon,status) =>
    ({date,title,desc,kind,theme,icon,status});

  function recurringEvents(year) {
    const events = [
      makeEvent(year+'-01-01',"New Year's Day",'Thailand public holiday and the first day of the calendar year.','holiday','new-year','🎆','official'),
      makeEvent(year+'-01-16',"Thailand Teachers' Day",'A day to honour teachers and the teaching profession.','cultural','national','📚','cultural'),
      makeEvent(year+'-02-14',"Valentine's Day",'A popular cultural celebration.','cultural','valentines','❤️','cultural'),
      makeEvent(year+'-04-06','Chakri Memorial Day','Thailand national public holiday.','holiday','royal','👑','official'),
      makeEvent(year+'-04-13','Songkran Festival · Day 1','Thai New Year water festival.','festival','songkran','💦','official'),
      makeEvent(year+'-04-14','Songkran Festival · Day 2','Songkran family and water celebrations.','festival','songkran','💦','official'),
      makeEvent(year+'-04-15','Songkran Festival · Day 3','The third main day of Songkran.','festival','songkran','💦','official'),
      makeEvent(year+'-05-01','National Labour Day','A day recognising workers.','holiday','national','⚒️','cultural'),
      makeEvent(year+'-05-04','Coronation Day','Thailand national public holiday.','holiday','royal','👑','official'),
      makeEvent(year+'-06-03',"H.M. Queen Suthida's Birthday",'Thailand national public holiday.','holiday','royal','💜','official'),
      makeEvent(year+'-07-28',"H.M. King Maha Vajiralongkorn's Birthday",'Thailand national public holiday.','holiday','royal','👑','official'),
      makeEvent(year+'-08-12',"Queen Sirikit The Queen Mother's Birthday · Mother's Day",'Thailand national public holiday and National Mother’s Day.','holiday','royal','💙','official'),
      makeEvent(year+'-10-13','King Bhumibol Adulyadej The Great Memorial Day','Thailand national remembrance day.','holiday','royal','🕯️','official'),
      makeEvent(year+'-10-23','King Chulalongkorn Memorial Day','Thailand national remembrance day.','holiday','royal','👑','cultural'),
      makeEvent(year+'-12-05',"King Bhumibol's Birthday · National Day · Father's Day",'Thailand National Day and Father’s Day.','holiday','royal','💛','official'),
      makeEvent(year+'-12-10','Constitution Day','Thailand national public holiday.','holiday','national','📜','official'),
      makeEvent(year+'-12-25','Christmas Day','Christmas celebration. Upload a video to show it automatically on this date.','festival','christmas','🎄','cultural'),
      makeEvent(year+'-12-31',"New Year's Eve",'Year-end countdown and celebrations.','festival','new-year','🎆','cultural')
    ];
    const jan1 = new Date(Date.UTC(year,0,1));
    const firstSaturday = 1 + ((6 - jan1.getUTCDay() + 7) % 7);
    const childrenDay = firstSaturday + 7;
    events.push(makeEvent(year+'-01-'+String(childrenDay).padStart(2,'0'),"Thailand National Children's Day",'Observed on the second Saturday of January.','cultural','children','🦖','cultural'));
    // Movable lunar observances are estimates for future years, not official confirmations.
    // The 2027 list above uses the published 2027 dates; later years are marked expected.
    const lunarShift = Math.round((year - 2027) * 354.367);
    const shifted = base => {
      const d = new Date(base+'T00:00:00Z');
      d.setUTCDate(d.getUTCDate()+lunarShift);
      return d.toISOString().slice(0,10);
    };
    [
      [shifted('2027-02-21'),'Makha Bucha Day','Buddhist holy day · expected lunar date','religious','buddhist','🪷'],
      [shifted('2027-05-20'),'Visakha Bucha Day','Buddhist holy day · expected lunar date','religious','buddhist','🪷'],
      [shifted('2027-07-18'),'Asarnha Bucha Day','Buddhist holy day · expected lunar date','religious','buddhist','🪷'],
      [shifted('2027-07-19'),'Khao Phansa · Buddhist Lent begins','Buddhist Lent begins · expected lunar date','festival','buddhist','🕯️'],
      [shifted('2027-10-15'),'Ok Phansa','End of Buddhist Lent · expected lunar date','festival','buddhist','🪷'],
      [shifted('2027-11-13'),'Loy Krathong Festival','Festival of lights and floating krathongs · expected lunar date','festival','loy','🪷'],
      [shifted('2027-10-15'),'Thadingyut Festival','Myanmar lighting festival · expected lunar date','festival','buddhist','🪔'],
      [shifted('2027-11-12'),'Tazaungdaing Festival','Myanmar Festival of Lights · expected lunar date','festival','buddhist','🏮'],
      [shifted('2027-02-06'),'Chinese New Year','Lunar New Year · expected date','cultural','chinese','🧧']
    ].forEach(([date,title,desc,kind,theme,icon]) => events.push(makeEvent(date,title,desc,kind,theme,icon,'expected')));
    return events;
  }

  function eventsForYear(year) {
    if (year === 2027 && seed2027.length) {
      const list = seed2027.map(e => ({...e}));
      if (!list.some(e => e.date === '2027-12-25')) {
        list.push(makeEvent('2027-12-25','Christmas Day','Christmas celebration.','festival','christmas','🎄','cultural'));
      }
      if (!list.some(e => e.title === 'Thadingyut Festival')) {
        list.push(makeEvent('2027-10-15','Thadingyut Festival · Expected','Myanmar lighting festival; date is an indicative cultural-calendar date and should be confirmed locally.','festival','buddhist','🪔','expected'));
      }
      if (!list.some(e => e.title === 'Tazaungdaing Festival')) {
        list.push(makeEvent('2027-11-12','Tazaungdaing Festival · Expected','Myanmar Festival of Lights; date is indicative and should be confirmed locally.','festival','buddhist','🏮','expected'));
      }
      return list;
    }
    if (year === 2026) {
      return [
        makeEvent('2026-11-24','Loy Krathong Festival','The full-moon festival of lights and floating krathongs.','festival','loy','🪷','cultural'),
        makeEvent('2026-11-24','Tazaungdaing Festival','Myanmar Festival of Lights; local observance date should be confirmed.','festival','buddhist','🏮','expected'),
        makeEvent('2026-12-05',"King Bhumibol's Birthday · National Day · Father's Day",'Thailand national day.','holiday','royal','💛','official'),
        makeEvent('2026-12-07','Substitution for 5 December Holiday','Substitute holiday.','holiday','royal','💛','official'),
        makeEvent('2026-12-10','Constitution Day','Thailand national public holiday.','holiday','national','📜','official'),
        makeEvent('2026-12-25','Christmas Day','Christmas celebration.','festival','christmas','🎄','cultural'),
        makeEvent('2026-12-31',"New Year's Eve",'Year-end countdown and celebrations.','festival','new-year','🎆','cultural')
      ].filter(e => e.date);
    }
    return recurringEvents(year);
  }

  function currentEvents() {
    const p = today();
    return eventsForYear(p.year).sort((a,b) => a.date.localeCompare(b.date));
  }

  function monthLabel(year, month) {
    return new Intl.DateTimeFormat(typeof lang !== 'undefined' && lang === 'th' ? 'th-TH' : 'en-US',
      {month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,month,1)));
  }
  function dateLabel(key) {
    return new Intl.DateTimeFormat(typeof lang !== 'undefined' && lang === 'th' ? 'th-TH' : 'en-US',
      {weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(key+'T00:00:00Z'));
  }

  function setGlobalEvents(events) {
    window.__pdkThailandFestivalEvents = events;
    window.__pdkThailandFestivalLookup = events.reduce((map,e) => {
      (map[e.date] || (map[e.date] = [])).push(e); return map;
    }, {});
  }

  async function fetchMedia(force) {
    if (!currentUser || !sb) return [];
    if (!force && Date.now() - lastMediaFetch < 30000) return mediaRows;
    let result = await sb.from('festival_media')
      .select('id,festival_date,festival_name,festival_kind,festival_theme,display_time,blob_path,content_type,file_size_bytes,display_settings')
      .order('festival_date',{ascending:true});
    if (result.error && /display_settings/i.test(result.error.message||'')) {
      result = await sb.from('festival_media')
        .select('id,festival_date,festival_name,festival_kind,festival_theme,display_time,blob_path,content_type,file_size_bytes')
        .order('festival_date',{ascending:true});
    }
    const {data,error} = result;
    if (error) throw error;
    mediaRows = data || [];
    lastMediaFetch = Date.now();
    return mediaRows;
  }

  async function fetchActiveMedia(date, force) {
    if (!currentUser || !sb) return [];
    const cached = activeMediaCache.get(date);
    if (!force && cached && cached.expires > Date.now()) return cached.rows;
    if (!force && !cached) {
      // Show the last known video immediately after a page reload; refresh the list in the background.
      try {
        const saved = JSON.parse(localStorage.getItem('pdk-active-media-v1:'+date) || 'null');
        if (saved && Array.isArray(saved.rows) && saved.rows.length && Date.now() - saved.at < 7200000) {
          activeMediaCache.set(date,{rows:saved.rows,expires:Date.now()+30000});
          fetchActiveMedia(date,true).catch(() => {});
          return saved.rows;
        }
      } catch (_) {}
    }
    // Fetch only the selected date and the shared Normal-day video instead of
    // downloading every festival record before the Date & Time video can start.
    let result = await sb.from('festival_media')
      .select('id,festival_date,festival_name,festival_kind,festival_theme,display_time,blob_path,content_type,file_size_bytes,display_settings')
      .or('festival_date.eq.'+date+',festival_kind.eq.normal')
      .order('festival_date',{ascending:false});
    if (result.error && /display_settings/i.test(result.error.message||'')) {
      result = await sb.from('festival_media')
        .select('id,festival_date,festival_name,festival_kind,festival_theme,display_time,blob_path,content_type,file_size_bytes')
        .or('festival_date.eq.'+date+',festival_kind.eq.normal')
        .order('festival_date',{ascending:false});
    }
    const {data,error} = result;
    if (error) throw error;
    const rows = data || [];
    activeMediaCache.set(date,{rows,expires:Date.now()+30000});
    try { localStorage.setItem('pdk-active-media-v1:'+date,JSON.stringify({at:Date.now(),rows})); } catch (_) {}
    return rows;
  }

  async function signedUrl(path) {
    const cached = signedUrlCache.get(path);
    if (cached && cached.expires > Date.now()) return cached.url;
    try {
      const saved = JSON.parse(localStorage.getItem('pdk-signed-url-v1:'+path) || 'null');
      if (saved && saved.url && saved.expires > Date.now()) { signedUrlCache.set(path,saved); return saved.url; }
    } catch (_) {}
    const {data,error} = await sb.storage.from(BUCKET).createSignedUrl(path,3600);
    if (error) throw error;
    const entry = {url:data.signedUrl,expires:Date.now()+3000000};
    signedUrlCache.set(path,entry);
    try { localStorage.setItem('pdk-signed-url-v1:'+path,JSON.stringify(entry)); } catch (_) {}
    return data.signedUrl;
  }

  // Festival videos are several MB and every new signed URL is a new browser cache
  // entry, so keep one copy on the device, keyed by the storage path.
  const VIDEO_CACHE='pdk-festival-video-v1';
  const videoSources=new Map();
  async function videoSource(path){
    const kept=videoSources.get(path);
    if(kept&&(kept.startsWith('blob:')||(signedUrlCache.get(path)?.expires||0)>Date.now()))return kept;
    const key='/__festival-video__/'+encodeURIComponent(path);
    try{
      const hit=window.caches&&await (await caches.open(VIDEO_CACHE)).match(key);
      if(hit){const local=URL.createObjectURL(await hit.blob());videoSources.set(path,local);return local;}
    }catch(_){}
    const url=await signedUrl(path);
    videoSources.set(path,url);
    if(window.caches&&!navigator.connection?.saveData){
      setTimeout(async()=>{
        try{
          const response=await fetch(url);
          if(response.status!==200)return;
          const cache=await caches.open(VIDEO_CACHE);
          await cache.put(key,response);
          const keys=await cache.keys();
          await Promise.all(keys.slice(0,Math.max(0,keys.length-2)).map(k=>cache.delete(k)));
        }catch(_){}
      },15000);
    }
    return url;
  }

  function activeDateAndTitle() {
    const preview = window.__pdkFestivalDateTimePreview;
    if (preview && preview.date) return {date:preview.date,title:preview.title || ''};
    const p = today();
    if (!window.__pdkThailandFestivalLookup) setGlobalEvents(eventsForYear(p.year));
    const dayEvents = (window.__pdkThailandFestivalLookup || {})[p.key] || [];
    return {date:p.key,title:dayEvents[0]?.title || ''};
  }

  function builtInVideoForEvent(event) {
    const title = String(event?.title || '').toLowerCase();
    if (title.includes('children')) return '/Thailand%20National%20Children%E2%80%99s%20Day.mp4';
    if (title.includes('new year')) return '/festival-newyear-v2.mp4';
    if (title.includes('loy krathong')) return '/festival-loykrathong-v2.mp4';
    // PDK.mp4 was removed from the current main branch. Reuse the verified
    // immutable production artifact from the last deployment that contained it.
    return '';
  }

  function prioritizeVideoFetch(url) {
    if (!url || !/^https?:/i.test(url)) return;
    // Start a high-priority browser preload as soon as the private signed URL
    // is known; the video element then reuses the same cached response.
    const existing = document.querySelector('link[data-pdk-active-video-preload]');
    if (existing && existing.href === url) return;
    if (existing) existing.remove();
    const hint = document.createElement('link');
    hint.rel = 'preload';
    hint.as = 'video';
    hint.href = url;
    hint.crossOrigin = 'anonymous';
    hint.fetchPriority = 'high';
    hint.dataset.pdkActiveVideoPreload = '1';
    document.head.appendChild(hint);
  }

  // First-frame poster cache: shows the last-seen frame of a managed video instantly on later visits.
  function posterKey(id){return 'pdk-video-poster-v1:'+id;}
  function cachedPoster(id){try{return localStorage.getItem(posterKey(id))||'';}catch(_){return '';}}
  function capturePoster(id,url){
    try{
      if(!id||!url||cachedPoster(id))return;
      const probe=document.createElement('video');
      probe.crossOrigin='anonymous';probe.muted=true;probe.preload='auto';probe.playsInline=true;
      const done=()=>{try{probe.removeAttribute('src');probe.load();}catch(_){}};
      probe.addEventListener('error',done,{once:true});
      probe.addEventListener('loadeddata',()=>{
        try{
          const w=Math.min(480,probe.videoWidth||480),h=Math.round(w*(probe.videoHeight||270)/(probe.videoWidth||480));
          const c=document.createElement('canvas');c.width=w;c.height=h;
          c.getContext('2d').drawImage(probe,0,0,w,h);
          const data=c.toDataURL('image/jpeg',0.6);
          if(data.length<200000)localStorage.setItem(posterKey(id),data);
        }catch(_){}
        done();
      },{once:true});
      probe.src=url;
    }catch(_){}
  }

  function bindVideoPlayback(card, video) {
    if (video.dataset.festivalPlaybackBound) return;
    const markReady = () => {
      card.classList.remove('pdk-video-pending','pdk-video-no-media','pdk-video-fallback');
      card.classList.add('pdk-video-ready');
    };
    // loadeddata means the first frame is decoded; don't wait for the later
    // "playing" event before revealing the video card to the user.
    video.addEventListener('loadeddata',markReady);
    video.addEventListener('canplay',markReady);
    video.addEventListener('playing',markReady);
    video.addEventListener('error',()=>{
      card.classList.remove('pdk-video-pending','pdk-video-ready','pdk-video-fallback');
      card.classList.add('pdk-video-no-media');
    });
    video.dataset.festivalPlaybackBound='1';
  }

  function clampVideoSetting(value,min,max,fallback) {
    const number=Number(value);
    return Number.isFinite(number)?Math.max(min,Math.min(max,number)):fallback;
  }

  function normalizeVideoDisplaySettings(value) {
    const settings=value&&typeof value==='object'?value:{};
    return {
      zoom:clampVideoSetting(settings.zoom,1,2.2,1),
      x:clampVideoSetting(settings.x,0,100,50),
      y:clampVideoSetting(settings.y,0,100,50)
    };
  }

  function applyVideoDisplaySettings(video,value) {
    if(!video)return;
    const settings=normalizeVideoDisplaySettings(value);
    video.style.objectFit='cover';
    video.style.objectPosition=settings.x+'% '+settings.y+'%';
    video.style.transform='scale('+settings.zoom+')';
    video.style.transformOrigin='center center';
  }

  function ensureVideoAdjustButton(card,row,video) {
    let button=card.querySelector('#pdkVideoAdjustButton');
    const hasSettings=row&&Object.prototype.hasOwnProperty.call(row,'display_settings');
    if(currentRole!=='owner'||!hasSettings){
      if(button)button.remove();
      return;
    }
    if(!button){
      if(window.getComputedStyle&&window.getComputedStyle(card).position==='static')card.style.position='relative';
      button=document.createElement('button');
      button.id='pdkVideoAdjustButton';
      button.type='button';
      button.textContent=t('⚙ Adjust video','⚙ Video ချိန်ညှိ');
      button.setAttribute('aria-label',t('Adjust festival video framing','Festival Video ကို ချိန်ညှိရန်'));
      card.appendChild(button);
    }
    button.onclick=event=>{
      event.preventDefault();event.stopPropagation();
      openVideoAdjuster(row,video);
    };
  }

  function openVideoAdjuster(row,sourceVideo) {
    if(currentRole!=='owner'||!row||!Object.prototype.hasOwnProperty.call(row,'display_settings'))return;
    const sourceUrl=sourceVideo?.currentSrc||sourceVideo?.querySelector('source')?.src||sourceVideo?.src||'';
    if(!sourceUrl)return;
    const initial=normalizeVideoDisplaySettings(row.display_settings);
    let zoom=initial.zoom,x=initial.x,y=initial.y,drag=null;
    const modal=document.createElement('div');
    modal.id='pdkVideoAdjuster';
    modal.innerHTML='<section class="pdk-vadj-panel" role="dialog" aria-modal="true" aria-labelledby="pdkVideoAdjustTitle">'+
      '<h3 id="pdkVideoAdjustTitle">'+t('Adjust video framing','Video အနေအထား ချိန်ညှိရန်')+'</h3>'+
      '<p>'+t('Drag the video to move the crop. Use Zoom to enlarge or reduce the visible area.','Video ကို လက်ဖြင့်ဆွဲ၍ နေရာရွှေ့ပါ။ Zoom ဖြင့် ချဲ့/ချုံ့နိုင်ပါသည်။')+'</p>'+
      '<div class="pdk-vadj-preview"><video muted loop playsinline preload="auto"></video></div>'+
      '<label>'+t('Zoom','Zoom')+' · <strong data-zoom-label></strong><input data-zoom type="range" min="100" max="220" step="1"></label>'+
      '<div class="pdk-vadj-actions"><button type="button" data-reset>'+t('Reset','မူလအတိုင်း')+'</button><button type="button" data-cancel>'+t('Cancel','မလုပ်တော့ပါ')+'</button><button type="button" class="gold" data-save>'+t('Save for Owner and Staff','Owner / Staff အတွက် သိမ်းမည်')+'</button></div>'+
      '<p class="pdk-vadj-status" aria-live="polite"></p></section>';
    document.body.appendChild(modal);
    const preview=modal.querySelector('.pdk-vadj-preview');
    const previewVideo=modal.querySelector('video');
    const zoomInput=modal.querySelector('[data-zoom]');
    const zoomLabel=modal.querySelector('[data-zoom-label]');
    const status=modal.querySelector('.pdk-vadj-status');
    const save=modal.querySelector('[data-save]');
    previewVideo.src=sourceUrl;
    previewVideo.style.objectFit='cover';
    previewVideo.muted=true;previewVideo.loop=true;previewVideo.playsInline=true;
    previewVideo.load();
    const play=previewVideo.play();if(play?.catch)play.catch(()=>{});
    const apply=()=>{
      previewVideo.style.objectPosition=x+'% '+y+'%';
      previewVideo.style.transform='scale('+zoom+')';
      previewVideo.style.transformOrigin='center center';
      zoomInput.value=String(Math.round(zoom*100));
      zoomLabel.textContent=Math.round(zoom*100)+'%';
    };
    const close=()=>{previewVideo.pause();modal.remove()};
    apply();
    preview.addEventListener('pointerdown',event=>{
      drag={id:event.pointerId,x:event.clientX,y:event.clientY};
      preview.setPointerCapture(event.pointerId);
      preview.style.cursor='grabbing';
    });
    preview.addEventListener('pointermove',event=>{
      if(!drag||drag.id!==event.pointerId)return;
      const width=Math.max(1,preview.clientWidth),height=Math.max(1,preview.clientHeight);
      x=Math.max(0,Math.min(100,x-(event.clientX-drag.x)/width*100));
      y=Math.max(0,Math.min(100,y-(event.clientY-drag.y)/height*100));
      drag.x=event.clientX;drag.y=event.clientY;apply();
    });
    const endDrag=()=>{drag=null;preview.style.cursor='grab'};
    preview.addEventListener('pointerup',endDrag);
    preview.addEventListener('pointercancel',endDrag);
    zoomInput.oninput=()=>{zoom=clampVideoSetting(Number(zoomInput.value)/100,1,2.2,1);apply()};
    modal.querySelector('[data-reset]').onclick=()=>{zoom=1;x=50;y=50;apply()};
    modal.querySelector('[data-cancel]').onclick=close;
    modal.addEventListener('click',event=>{if(event.target===modal)close()});
    save.onclick=async()=>{
      save.disabled=true;save.textContent=t('Saving…','သိမ်းနေသည်…');status.textContent='';
      try{
        const settings={zoom:Number(zoom.toFixed(2)),x:Math.round(x),y:Math.round(y)};
        const {error}=await sb.from('festival_media').update({display_settings:settings}).eq('id',row.id);
        if(error)throw error;
        row.display_settings=settings;
        mediaRows=mediaRows.map(item=>item.id===row.id?{...item,display_settings:settings}:item);
        activeMediaCache.forEach(cache=>{cache.rows=cache.rows.map(item=>item.id===row.id?{...item,display_settings:settings}:item)});
        lastMediaFetch=0;
        applyVideoDisplaySettings(sourceVideo,settings);
        close();
        alert(t('Video framing saved. Staff devices will use the same view.','Video အနေအထား သိမ်းပြီးပါပြီ။ Staff ဖုန်းများတွင်လည်း အတူတူ ပြသပါမည်။'));
      }catch(error){
        status.textContent=t('Could not save video framing: ','Video အနေအထား မသိမ်းနိုင်ပါ: ')+(error.message||error);
        save.disabled=false;save.textContent=t('Save for Owner and Staff','Owner / Staff အတွက် သိမ်းမည်');
      }
    };
  }

  async function syncDateTimeVideo(force) {
    const card = document.getElementById('appDateTime');
    if (!card || !currentUser) return;
    if (!card.classList.contains('pdk-video-ready')) {
      card.classList.add('pdk-video-pending');
      card.classList.remove('pdk-video-no-media','pdk-video-fallback');
    }
    const selected = activeDateAndTitle();
    // Apply the Owner normal-day Video ON/OFF layout immediately and synchronously.
    // It only depends on the local setting, so it must not wait for (or fail with) the media fetch.
    const staffDateTime = !!card.closest('#pdkStaffDateTimeDock');
    let normalVideoDisabled = false;
    if (!selected.title) {
      const preferenceKey = staffDateTime
        ? 'pdk-staff-normal-day-video-v1'
        : 'pdk-owner-normal-day-video-v1';
      try { normalVideoDisabled = localStorage.getItem(preferenceKey) === 'off'; } catch (_) {}
    }
    card.classList.toggle('pdk-owner-normal-video-off',normalVideoDisabled && !staffDateTime);
    card.classList.toggle('pdk-staff-normal-video-off',normalVideoDisabled && staffDateTime);
    document.documentElement.classList.toggle('pdk-owner-normal-video-off',normalVideoDisabled && !staffDateTime);
    document.documentElement.classList.toggle('pdk-staff-normal-video-off',normalVideoDisabled && staffDateTime);
    try {
      const rows = await fetchActiveMedia(selected.date,!!force);
      const normalRows = rows
        .filter(x => x.festival_kind === 'normal')
        .sort((a,b) => b.festival_date.localeCompare(a.festival_date));
      // Festival media always takes priority on an event date. On ordinary dates,
      // Owner uses the most recently applicable Normal-day video as the persistent
      // daily background instead of requiring an upload for every calendar date.
      // Festival-day media has strict priority and must match the selected event.
      // On every ordinary day, keep the latest configured Normal-day video active
      // for both Owner and Staff instead of requiring a separate upload per date.
      let row = selected.title
        ? (rows.find(x => x.festival_date === selected.date && String(x.festival_name || '').trim().toLowerCase() === String(selected.title || '').trim().toLowerCase() && x.festival_kind !== 'normal')
          || (staffDateTime
            ? (() => {
                const sameDay = rows.filter(x => x.festival_date === selected.date && x.festival_kind !== 'normal');
                return sameDay.length === 1 ? sameDay[0] : null;
              })()
            : null))
        : (normalRows.find(x => x.festival_date === selected.date)
          || normalRows.find(x => x.festival_date <= selected.date)
          || normalRows[0]);
      if (normalVideoDisabled) row = null;
      const video = card.querySelector('.pdk-festival-video');
      if (!video) return;
      if (!row) {
        ensureVideoAdjustButton(card,null,video);
        applyVideoDisplaySettings(video,null);
      }
      const source = video.querySelector('source');
      if (!video.dataset.pdkOriginalSrc) {
        video.dataset.pdkOriginalSrc = source?.getAttribute('src') || video.getAttribute('src') || '';
      }
      const scene = card.querySelector('.pdk-festival-scene');
      const current = source?.getAttribute('src') || video.getAttribute('src') || '';
      const holidayLabel = document.getElementById('appHolidayValue');

      if (!row) {
        const events = (window.__pdkThailandFestivalLookup || {})[selected.date] || [];
        const event = selected.title
          ? events.find(e=>e.title===selected.title) || events[0]
          : events[0];

        // No festival on this date: stop and restore the normal dashboard media.
        // Never substitute the legacy PDK.mp4 on ordinary days.
        if (!event) {
          // Ordinary dates use the static dashboard scene, not a festival MP4.
          // Stop playback and release the media source so it consumes no video bandwidth.
          video.pause();
          video.removeAttribute('autoplay');
          video.setAttribute('preload','none');
          if (source) source.removeAttribute('src');
          else video.removeAttribute('src');
          video.load();
          delete video.dataset.festivalManaged;
          delete video.dataset.festivalMediaId;
          delete video.dataset.festivalBuiltin;
          card.classList.remove('has-owner-festival-video','pdk-video-ready','pdk-video-fallback','pdk-video-pending');
          card.classList.add('pdk-video-no-media');
          if (scene) scene.style.display = 'none';
          if (holidayLabel) holidayLabel.hidden = true;
          return;
        }

        const url = staffDateTime && String(event?.title || '').toLowerCase().includes('loy krathong')
          ? ''
          : builtInVideoForEvent(event);
        if (!url) {
          video.pause();
          video.removeAttribute('autoplay');
          video.setAttribute('preload','none');
          if (source) source.removeAttribute('src'); else video.removeAttribute('src');
          video.load();
          delete video.dataset.festivalManaged;
          delete video.dataset.festivalMediaId;
          delete video.dataset.festivalBuiltin;
          card.classList.remove('has-owner-festival-video','pdk-video-ready','pdk-video-fallback','pdk-video-pending');
          card.classList.add('pdk-video-no-media');
          if (scene) scene.style.display = 'none';
          if (holidayLabel) {
            holidayLabel.textContent = t('No video uploaded · ','Video မတင်ရသေးပါ · ')+event.title;
            holidayLabel.hidden = false;
            holidayLabel.classList.add('is-special');
            holidayLabel.classList.remove('is-holiday');
          }
          return;
        }
        bindVideoPlayback(card,video);
        if (current !== url) {
          card.classList.remove('pdk-video-ready','pdk-video-fallback');
          video.pause();
          if (source) source.src = url; else video.src = url;
          delete video.dataset.festivalManaged;
          delete video.dataset.festivalMediaId;
          video.dataset.festivalBuiltin = '1';
          video.setAttribute('preload','auto');
          video.setAttribute('fetchpriority','high');
          video.setAttribute('muted','');
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.load();
        }
        if (video.paused) {
          const play = video.play();
          if (play && play.catch) play.catch(() => {});
        }
        if (event && holidayLabel) {
          holidayLabel.textContent=event.title;
          holidayLabel.hidden=false;
          holidayLabel.classList.add('is-special');
          holidayLabel.classList.remove('is-holiday');
        }
        if (scene) scene.style.display = 'none';
        card.classList.add('has-owner-festival-video');
        return;
      }

      const url = await videoSource(row.blob_path);
      applyVideoDisplaySettings(video,row.display_settings);
      ensureVideoAdjustButton(card,row,video);
      prioritizeVideoFetch(url);
      if(holidayLabel){holidayLabel.textContent=row.festival_name;holidayLabel.hidden=false;holidayLabel.classList.add('is-special');holidayLabel.classList.remove('is-holiday');}
      bindVideoPlayback(card,video);
      if (current !== url) {
        card.classList.remove('pdk-video-ready','pdk-video-fallback');
        video.pause();
        if (source) source.src = url; else video.src = url;
        delete video.dataset.festivalBuiltin;
        video.dataset.festivalManaged = '1';
        video.dataset.festivalMediaId = row.id;
        { const pc = cachedPoster(row.id); if (pc) video.poster = pc; else video.removeAttribute('poster'); }
        capturePoster(row.id,url);
        video.setAttribute('preload','auto');
          video.setAttribute('fetchpriority','high');
        video.setAttribute('muted','');
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.load();
      }
      if (video.paused) {
        const play = video.play();
        if (play && play.catch) play.catch(() => {});
      }
      if (scene) scene.style.display = 'none';
      card.classList.add('has-owner-festival-video');
    } catch (error) {
      card.classList.remove('pdk-video-pending','pdk-video-ready','pdk-video-fallback');
      card.classList.add('pdk-video-no-media');
      console.warn('Festival video sync failed:',error);
    }
  }

  function renderCalendar() {
    const root = document.getElementById('pageContent');
    if (!root) return;
    root.dataset.uiPage = 'festivals';
    if (!currentUser || currentRole !== 'owner') {
      root.innerHTML = '<section class="panel"><h2>🎉 Thailand Festival Calendar</h2><p>Owner access only.</p></section>';
      return;
    }
    const p = today();
    if (calendarViewYear == null) calendarViewYear = p.year;
    const year = calendarViewYear;
    const all = eventsForYear(year).sort((a,b)=>a.date.localeCompare(b.date));
    setGlobalEvents(all);
    const firstMonth = year === p.year ? p.month - 1 : 0;
    const months = Array.from({length:12-firstMonth},(_,i)=>firstMonth+i);
    const eventMap = all.reduce((m,e)=>{(m[e.date]||(m[e.date]=[])).push(e);return m;},{});
    const monthHtml = months.map(month => {
      const firstDay = new Date(Date.UTC(year,month,1)).getUTCDay();
      const offset = (firstDay + 6) % 7;
      const days = new Date(Date.UTC(year,month+1,0)).getUTCDate();
      let cells = '';
      for (let i=0;i<offset;i++) cells += '<span class="pdk-fc-empty"></span>';
      for (let d=1;d<=days;d++) {
        const key = year+'-'+String(month+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
        const ev = eventMap[key] || [];
        const dow = new Date(Date.UTC(year,month,d)).getUTCDay();
        const cls = ['pdk-fc-day',dow===0||dow===6?'is-weekend':'',ev.length?'has-event':'',
          ev.some(x=>x.status==='official')?'is-official':'',
          ev.some(x=>x.status==='expected')&&!ev.some(x=>x.status==='official')?'is-expected':'',
          key===p.key?'is-today':''].filter(Boolean).join(' ');
        cells += '<button type="button" class="'+cls+'" data-pdk-fc-date="'+key+'" aria-label="'+escapeHtml(key+' '+ev.map(x=>x.title).join(', '))+'">'+d+(ev.length?'<i class="pdk-fc-mark"></i>':'')+'</button>';
      }
      const count = all.filter(e=>Number(e.date.slice(5,7))===month+1).length;
      return '<section class="pdk-fc-month"><h3>'+escapeHtml(monthLabel(year,month))+' <small>'+count+' '+t('dates','ရက်')+'</small></h3><div class="pdk-fc-week">'+['M','T','W','T','F','S','S'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="pdk-fc-days">'+cells+'</div></section>';
    }).join('');
    const rangeStart = year === p.year ? p.key : year+'-01-01';
    const upcoming = all.filter(e=>e.date>=rangeStart).slice(0,8);
    root.innerHTML = '<div class="pdk-festival-calendar"><section class="panel"><div class="pdk-fc-head"><div><h2>🎉 '+t('Thailand Festival Calendar','ထိုင်းနိုင်ငံ၏ နေ့ထူးနေ့မြတ် ပြက္ခဒိန်')+'</h2><p>'+t('Festival schedule and media for '+year,year+' ခုနှစ် ပွဲတော်အစီအစဉ်နှင့် Media')+'</p></div><div class="pdk-fc-year-tools"><button type="button" data-pdk-fc-year="-1" aria-label="Previous year">‹</button><span class="pdk-fc-year">'+year+'</span><button type="button" data-pdk-fc-year="1" aria-label="Next year">›</button></div></div><div class="pdk-fc-summary"><div><b>'+months.length+'</b><span>'+t('Months','လ')+'</span></div><div><b>'+new Set(all.map(e=>e.date)).size+'</b><span>'+t('Festival dates','ပွဲရက်များ')+'</span></div><div><b>'+all.length+'</b><span>'+t('Events','ပွဲများ')+'</span></div></div></section><section class="panel"><h3>✨ '+t('Upcoming festivals','လာမည့်ပွဲတော်များ')+'</h3><div class="pdk-fc-upcoming">'+upcoming.map(e=>'<div class="pdk-fc-upcoming-item"><div class="pdk-fc-upcoming-date">'+dateLabel(e.date)+'</div><div><strong>'+escapeHtml(e.icon+' '+e.title)+'</strong><small>'+escapeHtml(e.kind+' · '+e.status)+'</small></div></div>').join('')+'</div></section><div class="pdk-fc-months">'+monthHtml+'</div><section class="panel" id="pdkFestivalVideoManager"><h3>🎬 '+t('Festival Video Manager','ပွဲတော် Video စီမံခန့်ခွဲမှု')+'</h3><p class="subtle">'+t('Upload one video for each festival. Preview before the date; it will play automatically on the festival date.','ပွဲတစ်ခုချင်းစီအတွက် Video တင်နိုင်ပြီး ပွဲရက်မတိုင်မီ Preview ကြည့်နိုင်ပါသည်။ ပွဲရက်ရောက်လျှင် အလိုအလျောက် ပြသပါမည်။')+'</p><div id="pdkFestivalVideoManagerBody"><p>'+t('Loading festival videos…','Festival Video များ ဖတ်နေသည်…')+'</p></div></section></div>';
    const managerPanel = root.querySelector('#pdkFestivalVideoManager');
    if (managerPanel && !root.querySelector('#pdkNormalDayVideoManagerOpen')) {
      const normalButton = document.createElement('button');
      normalButton.type = 'button';
      normalButton.id = 'pdkNormalDayVideoManagerOpen';
      normalButton.className = 'gold';
      normalButton.textContent = t('＋ Manage Normal-day Videos','＋ ပုံမှန်ရက် Video များ စီမံရန်');
      normalButton.style.cssText = 'width:100%;min-height:42px;margin:0 0 12px;border-radius:10px;font-weight:800';
      managerPanel.insertBefore(normalButton, managerPanel.querySelector('h3').nextSibling);
      normalButton.addEventListener('click', openNormalDayVideoManager);
    }
    root.querySelectorAll('[data-pdk-fc-year]').forEach(btn=>btn.addEventListener('click',()=>{
      const next = calendarViewYear + Number(btn.dataset.pdkFcYear || 0);
      if (!Number.isFinite(next) || next < 2020 || next > 2040) return;
      calendarViewYear = next;
      window.__pdkFestivalDateTimePreview = null;
      renderCalendar();
    }));
    root.querySelectorAll('[data-pdk-fc-date]').forEach(btn=>btn.addEventListener('click',()=>{
      const key=btn.dataset.pdkFcDate;
      if (typeof openThailandFestivalDate === 'function') openThailandFestivalDate(key);
      window.__pdkFestivalDateTimePreview = null;
      setTimeout(()=>syncDateTimeVideo(true),50);
    }));
    renderManager();
  }

  async function renderManager() {
    const host = document.getElementById('pdkFestivalVideoManagerBody');
    if (!host || !currentUser || currentRole !== 'owner') return;
    try {
      const rows = await fetchMedia(true);
      const managerYear = calendarViewYear || today().year;
      const events = eventsForYear(managerYear).sort((a,b)=>a.date.localeCompare(b.date));
      const options = events.map(e => '<option value="'+escapeHtml(e.date+'|'+e.title)+'">'+escapeHtml(dateLabel(e.date)+' — '+e.title)+'</option>').join('');
      const existing = rows.filter(r => r.festival_kind !== 'normal' && r.festival_date.slice(0,4) === String(managerYear));
      host.innerHTML = '<div class="pdk-fvm-upload"><label for="pdkFestivalChoice">'+t('Festival / date','ပွဲတော် / ရက်စွဲ')+'</label><select id="pdkFestivalChoice">'+options+'</select><label for="pdkFestivalFile">'+t('Video file (MP4, WebM, MOV · max 500 MB)','Video ဖိုင် (MP4, WebM, MOV · အများဆုံး 500 MB)')+'</label><input id="pdkFestivalFile" type="file" accept="video/mp4,video/webm,video/quicktime"><button type="button" id="pdkFestivalUploadBtn" class="gold">'+t('＋ Upload Video','＋ Video တင်မည်')+'</button><div id="pdkFestivalUploadProgress" class="pdk-fvm-progress" hidden><div class="pdk-fvm-progress-track"><span></span></div><small>0%</small></div><p class="pdk-fvm-note">'+t('Only the Owner can upload or delete. Staff can view the scheduled video in Date & Time. Videos over 50 MB are compressed in this browser before upload.','Owner သာ Upload / Delete လုပ်နိုင်ပြီး Staff များက Date & Time တွင် ကြည့်ရှုနိုင်ပါသည်။ 50 MB ကျော် Video များကို Upload မလုပ်မီ Browser ထဲတွင် ချုံ့ပေးပါမည်။')+'</p></div><div class="pdk-fvm-list">'+(existing.length?existing.map(r=>'<article class="pdk-fvm-item"><div><strong>'+escapeHtml(r.festival_name)+'</strong><small>'+escapeHtml(dateLabel(r.festival_date))+' · '+(r.file_size_bytes/1048576).toFixed(1)+' MB</small></div><div class="pdk-fvm-actions"><button type="button" data-fvm-preview="'+escapeHtml(r.id)+'">'+t('▶ Preview','▶ ကြိုကြည့်')+'</button><button type="button" data-fvm-edit="'+escapeHtml(r.id)+'">'+t('Edit','ပြင်ဆင်ရန်')+'</button><button type="button" class="danger" data-fvm-delete="'+escapeHtml(r.id)+'">'+t('Delete','ဖျက်မည်')+'</button></div></article>').join(''):'<p>'+t('No videos uploaded for this year yet.','ယခုနှစ်အတွက် Video မတင်ရသေးပါ။')+'</p>')+'</div>';
      const storageSummary = document.createElement('div');
      storageSummary.className = 'pdk-fvm-storage-summary';
      storageSummary.innerHTML = '<strong>'+t('Storage in this list','ဤစာရင်း၏ Storage အသုံးပြုမှု')+'</strong><span>'+existing.length+' '+t('videos','ဗီဒီယို')+' · '+(existing.reduce((sum,row)=>sum+Number(row.file_size_bytes||0),0)/1048576).toFixed(1)+' MB</span>';
      host.insertBefore(storageSummary,host.querySelector('.pdk-fvm-list'));
      const resumeNote = document.createElement('p');
      resumeNote.className = 'pdk-fvm-note';
      resumeNote.textContent = '↻ '+t('If interrupted, reselect the same file and festival to resume where supported. Keep this page open while uploading.','Upload ပြတ်တောက်ပါက ပွဲရက်နှင့် ဖိုင်တူကို ပြန်ရွေး၍ ဆက်တင်နိုင်ပါသည်။ Upload ပြီးသည်အထိ ဤစာမျက်နှာကို ဖွင့်ထားပါ။');
      host.querySelector('.pdk-fvm-upload')?.appendChild(resumeNote);
      const select = host.querySelector('#pdkFestivalChoice');
      if (select) {
        const current = select.value;
        const selectedRow = existing.find(r=>r.festival_date+'|'+r.festival_name===current);
        if (selectedRow) host.querySelector('#pdkFestivalUploadBtn').disabled = true;
      }
      const uploadButton = host.querySelector('#pdkFestivalUploadBtn');
      if (uploadButton) {
        uploadButton.type = 'button';
        uploadButton.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
          void uploadVideo();
        }, true);
      }
      host.querySelectorAll('[data-fvm-preview]').forEach(btn=>btn.addEventListener('click',()=>previewManagedVideo(btn.dataset.fvmPreview)));
      host.querySelectorAll('[data-fvm-edit]').forEach(btn=>btn.addEventListener('click',()=>editManagedVideo(btn.dataset.fvmEdit,managerYear)));
      host.querySelectorAll('[data-fvm-delete]').forEach(btn=>btn.addEventListener('click',()=>deleteManagedVideo(btn.dataset.fvmDelete)));
      const refreshUploadButton = () => {
        const choice = host.querySelector('#pdkFestivalChoice')?.value || '';
        const row = existing.find(r=>r.festival_date+'|'+r.festival_name===choice);
        const button = host.querySelector('#pdkFestivalUploadBtn');
        if (button) button.disabled = !!row || busy;
      };
      const fileInput = host.querySelector('#pdkFestivalFile');
      if (fileInput && fileInput.dataset.autoUploadBound !== '1') {
        // Android's Gallery/File Picker returns through the input's change event.
        // Start the upload immediately so the user does not have to tap a second
        // button after returning from the picker. Keep the manual button as fallback.
        fileInput.addEventListener('change', event => {
          const file = event.currentTarget?.files?.[0];
          if (!file) return;
          event.stopPropagation();
          const selectedChoice = select?.value || '';
          if (!selectedChoice) {
            alert(t('Choose a festival date first.','ကျေးဇူးပြု၍ ပွဲရက်ကို အရင်ရွေးပါ။'));
            event.currentTarget.value = '';
            return;
          }
          void uploadVideo(file, selectedChoice);
        });
        fileInput.dataset.autoUploadBound = '1';
      }
      select?.addEventListener('change',refreshUploadButton);
      refreshUploadButton();
    } catch (error) {
      host.innerHTML = '<p role="alert">'+t('Could not load festival media: ','Festival Video များ ဖတ်မရပါ: ')+escapeHtml(error.message)+'</p>';
    }
  }

  function openNormalDayVideoManager() {
    if (!currentUser || currentRole !== 'owner') {
      alert(t('Owner access required.','Owner ခွင့်ပြုချက်လိုအပ်ပါသည်။'));
      return;
    }
    let modal = document.getElementById('pdkNormalDayVideoModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'pdkNormalDayVideoModal';
      modal.innerHTML = '<section class="pdk-ndv-dialog" role="dialog" aria-modal="true" aria-labelledby="pdkNormalDayVideoTitle">' +
        '<header><div><h2 id="pdkNormalDayVideoTitle">🎬 '+t('Normal-day Video Manager','ပုံမှန်ရက် Video စီမံခန့်ခွဲမှု')+'</h2><p>'+t('Upload a video for an ordinary date. It will play only when that date has no festival.','ပွဲတော်မရှိသော ပုံမှန်ရက်တွင်သာ ပြသမည့် Video ကို ထည့်ပါ။')+'</p></div><button type="button" data-ndv-close aria-label="Close">×</button></header>' +
        '<div class="pdk-ndv-form"><p class="pdk-fvm-note">'+t('Upload one default video. It will play on every ordinary day automatically; festival videos always take priority.','ပုံမှန်ရက်အားလုံးအတွက် Video တစ်ခုသာ တင်ပါ။ ပွဲရက်များတွင် သက်ဆိုင်ရာပွဲ Video က ဦးစားပေးပြသပါမည်။')+'</p><label for="pdkNormalDayFile">'+t('Video file (MP4, WebM, MOV · max 500 MB)','Video ဖိုင် (MP4, WebM, MOV · 500 MB အထိ)')+'</label><input id="pdkNormalDayFile" type="file" accept="video/mp4,video/webm,video/quicktime"><button type="button" class="gold" id="pdkNormalDayUploadBtn">'+t('＋ Upload Default Normal-day Video','＋ ပုံမှန်ရက်အတွက် Video တင်မည်')+'</button><p class="pdk-fvm-note">'+t('One default video is used for all non-festival dates. Delete it before replacing.','ပွဲမရှိသော ပုံမှန်ရက်အားလုံးတွင် Video တစ်ခုတည်းကို အသုံးပြုပါမည်။ အစားထိုးရန် အဟောင်းကို ဖျက်ပါ။')+'</p></div>' +
        '<h3>'+t('Uploaded Normal-day Videos','တင်ထားသော ပုံမှန်ရက် Video များ')+'</h3><div id="pdkNormalDayVideoList" class="pdk-fvm-list"><p>'+t('Loading…','ဖတ်နေသည်…')+'</p></div></section>';
      document.body.appendChild(modal);
      modal.addEventListener('click', event => {
        if (event.target === modal || event.target.closest('[data-ndv-close]')) modal.classList.remove('open');
      });
      modal.querySelector('#pdkNormalDayUploadBtn').addEventListener('click', async () => {
        const date = today().key;
        const file = modal.querySelector('#pdkNormalDayFile').files?.[0];
        if (!file) {
          alert(t('Choose a video file.','Video ဖိုင်ကို ရွေးပါ။'));
          return;
        }
        const exists = mediaRows.some(row => row.festival_kind === 'normal');
        if (exists) {
          alert(t('A default Normal-day video already exists. Delete it before replacing.','ပုံမှန်ရက်အတွက် Default Video ရှိပြီးသားဖြစ်သည်။ အစားထိုးရန် အဟောင်းကို ဖျက်ပါ။'));
          return;
        }
        const ok = await uploadVideo(file, date+'|Normal-day: Daily Message');
        if (ok) {
          modal.querySelector('#pdkNormalDayFile').value = '';
          await renderNormalDayVideoList();
        }
      });
    }
    modal.classList.add('open');
    renderNormalDayVideoList();
  }

  async function renderNormalDayVideoList() {
    const modal = document.getElementById('pdkNormalDayVideoModal');
    const host = modal?.querySelector('#pdkNormalDayVideoList');
    if (!host || !currentUser || currentRole !== 'owner') return;
    try {
      const rows = (await fetchMedia(true)).filter(row => row.festival_kind === 'normal')
        .sort((a,b) => b.festival_date.localeCompare(a.festival_date));
      host.innerHTML = rows.length ? rows.map(row =>
        '<article class="pdk-fvm-item"><div><strong>'+escapeHtml(dateLabel(row.festival_date))+'</strong><small>'+(Number(row.file_size_bytes||0)/1048576).toFixed(1)+' MB</small></div><div class="pdk-fvm-actions"><button type="button" data-ndv-preview="'+escapeHtml(row.id)+'">'+t('▶ Preview','▶ ကြိုကြည့်')+'</button><button type="button" class="danger" data-ndv-delete="'+escapeHtml(row.id)+'">'+t('Delete','ဖျက်မည်')+'</button></div></article>'
      ).join('') : '<p>'+t('No Normal-day videos uploaded yet.','ပုံမှန်ရက် Video မတင်ရသေးပါ။')+'</p>';
      host.querySelectorAll('[data-ndv-preview]').forEach(button => button.addEventListener('click',()=>previewManagedVideo(button.dataset.ndvPreview)));
      host.querySelectorAll('[data-ndv-delete]').forEach(button => button.addEventListener('click',async()=>{
        await deleteManagedVideo(button.dataset.ndvDelete);
        await renderNormalDayVideoList();
      }));
    } catch (error) {
      host.innerHTML = '<p role="alert">'+t('Could not load videos: ','Video များ ဖတ်မရပါ: ')+escapeHtml(error.message)+'</p>';
    }
  }

  window.openPdkNormalDayVideoManager = openNormalDayVideoManager;
  window.__pdkUploadNormalDayVideo = (date,name,file) => uploadVideo(file,date+'|Normal-day: '+(name || 'Daily Message'));
  window.__pdkGetNormalDayVideos = async () => (await fetchMedia(true)).filter(row=>row.festival_kind==='normal');
  window.__pdkDeleteNormalDayVideo = id => deleteManagedVideo(id);

  function loadTusClient() {
    if (window.tus && window.tus.Upload) return Promise.resolve(window.tus);
    return new Promise((resolve,reject)=>{
      const existing=document.querySelector('script[data-pdk-tus-client]');
      if(existing){existing.addEventListener('load',()=>resolve(window.tus),{once:true});existing.addEventListener('error',()=>reject(new Error('Could not load resumable upload library.')),{once:true});return;}
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js';
      script.async=true;script.dataset.pdkTusClient='1';
      script.onload=()=>window.tus&&window.tus.Upload?resolve(window.tus):reject(new Error('Resumable upload library did not initialize.'));
      script.onerror=()=>reject(new Error('Could not load resumable upload library.'));
      document.head.appendChild(script);
    });
  }

  async function uploadVideo(fileOverride, choiceOverride) {
    if (busy) return false;
    if (!currentUser || currentRole !== 'owner') { alert(t('Owner access required.','Owner ခွင့်ပြုချက်လိုအပ်ပါသည်။')); return false; }
    const host = document.getElementById('pdkFestivalVideoManagerBody');
    // Normal-day uploads pass the file and date directly from their own modal.
    // A click listener may pass a MouseEvent here, so only accept a real File-like object.
    const suppliedFile = fileOverride && typeof fileOverride.size === 'number' && typeof fileOverride.name === 'string';
    const choice = typeof choiceOverride === 'string'
      ? choiceOverride
      : (host?.querySelector('#pdkFestivalChoice')?.value || '');
    const file = suppliedFile ? fileOverride : host?.querySelector('#pdkFestivalFile')?.files?.[0];
    if (!choice || !file) {
      alert(t('Choose a date and a video file.','ရက်စွဲနှင့် Video ဖိုင်ကို ရွေးပါ။'));
      return false;
    }
    // Android/iOS file pickers sometimes report a valid video as
    // application/octet-stream (or an empty MIME type). Validate using the
    // filename extension as a safe fallback, then send a real video MIME type
    // to Supabase Storage so festival uploads behave like normal-day uploads.
    const extension = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
    const mimeByExtension = {mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime'};
    const detectedMime = /^video\/(mp4|webm|quicktime)$/i.test(file.type)
      ? file.type.toLowerCase()
      : (mimeByExtension[extension] || '');
    if (!detectedMime || file.size > MAX_BYTES) {
      alert(t('Choose MP4, WebM or MOV video no larger than 500 MB.','MP4, WebM သို့မဟုတ် MOV Video 500 MB ထက်မကြီးသောဖိုင်ကို ရွေးပါ။')); return false;
    }
    const [date,name] = choice.split('|');
    const isNormalDayUpload = name.startsWith('Normal-day: ');
    if (isNormalDayUpload && mediaRows.some(r=>r.festival_kind==='normal')) {
      alert(t('A default Normal-day video already exists. Delete it before uploading a replacement.','ပုံမှန်ရက်အတွက် Default Video ရှိပြီးသားဖြစ်သည်။ အစားထိုးရန် အဟောင်းကို ဖျက်ပါ။')); return false;
    }
    if (mediaRows.some(r=>r.festival_date===date && r.festival_name===name)) {
      alert(t('A video already exists. Delete it before uploading a replacement.','Video ရှိပြီးသားဖြစ်သည်။ အသစ်မတင်မီ အဟောင်းကို ဖျက်ပါ။')); return false;
    }
    busy = true;
    const button = isNormalDayUpload
      ? (document.getElementById('pdkNormalDayUploadBtn') || host?.querySelector('#pdkFestivalUploadBtn'))
      : host?.querySelector('#pdkFestivalUploadBtn');
    const originalButtonText = button?.textContent || '';
    if (button) { button.disabled = true; button.textContent = t('Uploading…','တင်နေသည်…'); }
    const progressWrap = !isNormalDayUpload ? host?.querySelector('#pdkFestivalUploadProgress') : null;
    const progressFill = progressWrap?.querySelector('.pdk-fvm-progress-track span');
    const progressLabel = progressWrap?.querySelector('small');
    if (progressWrap) { progressWrap.hidden = false; progressWrap.setAttribute('aria-live','polite'); }
    const updateProgress = (percent, uploaded, total) => {
      const value = Math.max(0,Math.min(100,percent));
      if (progressFill) progressFill.style.width = value+'%';
      if (progressLabel) progressLabel.textContent = value+'% · '+(uploaded/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB';
      if (button) button.textContent = t('Uploading… ','တင်နေသည်… ')+value+'%';
    };
    // randomUUID is unavailable in some embedded Android browsers. Avoid an
    // uncaught exception before the upload error handler can report the cause.
    // Keep the resume key based on the original file so re-selection is stable.
    const resumeKey = 'pdk-festival-upload-v1:'+date+'|'+name+'|'+file.name+'|'+file.size+'|'+(file.lastModified||0);
    let uploadId = '';
    try { uploadId = localStorage.getItem(resumeKey) || ''; } catch (_) {}
    if (!uploadId) {
      uploadId = (window.crypto && typeof window.crypto.randomUUID === 'function')
        ? window.crypto.randomUUID()
        : 'pdk-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
      try { localStorage.setItem(resumeKey,uploadId); } catch (_) {}
    }
    let uploadStage = 'starting';
    let uploadFile = file;
    let uploadMime = detectedMime;
    try {
      if (uploadFile.size > STORAGE_LIMIT_BYTES) {
        uploadStage = 'compressing video for Free Storage';
        if (button) button.textContent = t('Compressing video…','Video ချုံ့နေသည်…');
        uploadFile = await compressVideoForStorage(uploadFile,progress => {
          const percent=Math.max(0,Math.min(100,Math.round(progress*100)));
          if (progressWrap) {
            progressWrap.hidden=false;
            if (progressFill) progressFill.style.width=percent+'%';
            if (progressLabel) progressLabel.textContent=t('Compressing… ','ချုံ့နေသည်… ')+percent+'%';
          }
          if (button) button.textContent=t('Compressing… ','ချုံ့နေသည်… ')+percent+'%';
        });
        uploadMime = 'video/mp4';
        if (uploadFile.size > STORAGE_LIMIT_BYTES) throw new Error('Compressed video exceeds the 50 MB Free Storage limit.');
      }
      const safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90) || 'festival-video.mp4';
      const path = date+'/'+uploadId+'-'+safeName;
      uploadStage = 'checking login session';
      const {data:{session},error:sessionError} = await sb.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session?.access_token) throw new Error('Your login session expired. Sign in again and retry.');
      uploadStage = 'loading resumable uploader';
      const tus = await loadTusClient();
      uploadStage = 'uploading video to storage';
      await new Promise((resolve,reject)=>{
        let tusUpload;
        tusUpload = new tus.Upload(uploadFile,{
          endpoint:'https://tlefnqzpilajeuyysujb.storage.supabase.co/storage/v1/upload/resumable',
          headers:{authorization:'Bearer '+session.access_token,apikey:SUPABASE_KEY},
          retryDelays:[0,3000,5000,10000,20000],
          uploadDataDuringCreation:true,
          removeFingerprintOnSuccess:true,
          storeFingerprintForResuming:true,
          chunkSize:6*1024*1024,
          metadata:{bucketName:BUCKET,objectName:path,contentType:uploadMime,cacheControl:'0'},
          onError:error=>{reject(error)},
          onProgress:(uploaded,total)=>{
            const percent=Math.min(100,Math.round(uploaded/total*100));
            updateProgress(percent,uploaded,total);
          },
          onSuccess:resolve
        });
        tusUpload.findPreviousUploads().then(previous=>{
          if (previous && previous.length) tusUpload.resumeFromPreviousUpload(previous[0]);
          tusUpload.start();
        }).catch(reject);
      });
      uploadStage = 'saving festival record';
      const selectedEvent = currentEvents().find(e=>e.date===date && e.title===name) || {};
      const {data,error:insertError} = await sb.from('festival_media').insert({
        festival_date:date,festival_name:name,
        festival_kind:isNormalDayUpload ? 'normal' : (selectedEvent.kind || 'festival'),
        festival_theme:isNormalDayUpload ? 'normal' : (selectedEvent.theme || 'national'),
        display_time:'00:00:00',timezone:TZ,
        blob_url:'storage://'+BUCKET+'/'+path,blob_path:path,
        content_type:uploadMime,file_size_bytes:uploadFile.size,created_by:currentUser.id
      }).select('id,festival_date,festival_name,blob_path,content_type,file_size_bytes').single();
      if (insertError) {
        await sb.storage.from(BUCKET).remove([path]);
        throw insertError;
      }
      mediaRows.push(data);
      lastMediaFetch = Date.now();
      signedUrlCache.delete(path);
      try { localStorage.removeItem(resumeKey); } catch (_) {}
      alert(t('Video uploaded successfully. It will play automatically on its date.','Video တင်ပြီးပါပြီ။ သတ်မှတ်ရက်ရောက်လျှင် အလိုအလျောက် ပြသပါမည်။'));
      renderManager();
      syncDateTimeVideo(true);
      return true;
    } catch (error) {
      console.error('Festival video upload failed at '+uploadStage+':', error);
      alert(t('Upload failed during ','တင်မရပါ (အဆင့်: ')+uploadStage+': '+(error?.message || String(error)));
      return false;
    } finally {
      busy = false;
      if (button) { button.disabled = false; button.textContent = originalButtonText || t('＋ Upload Video','＋ Video တင်မည်'); }
      renderManager();
    }
  }

  async function deleteManagedVideo(id) {
    if (busy) return;
    const row = mediaRows.find(r=>r.id===id);
    if (!row) return;
    if (!confirm(t('Permanently delete this video from Cloud Storage and its database record? This cannot be undone.','ဤ Video ကို Cloud Storage နှင့် Database မှ အပြီးတိုင်ဖျက်မလား။ ပြန်ယူ၍မရပါ။'))) return;
    busy = true;
    try {
      const {error:removeError} = await sb.storage.from(BUCKET).remove([row.blob_path]);
      if (removeError) throw removeError;
      const activeCard=document.getElementById('appDateTime');
      const activeVideo=activeCard?.querySelector('.pdk-festival-video');
      if(activeVideo?.dataset.festivalMediaId===id){activeVideo.pause();const original=activeVideo.dataset.originalFestivalSource||'';const source=activeVideo.querySelector('source');if(source&&original)source.setAttribute('src',original);else if(source)source.removeAttribute('src');else if(original)activeVideo.setAttribute('src',original);else activeVideo.removeAttribute('src');activeVideo.load();delete activeVideo.dataset.festivalManaged;delete activeVideo.dataset.festivalMediaId;activeCard.classList.remove('has-owner-festival-video');const scene=activeCard.querySelector('.pdk-festival-scene');if(scene)scene.style.display='';}
      const {error:dbError} = await sb.from('festival_media').delete().eq('id',id);
      if (dbError) {
        alert(t('The file was removed from Storage, but its database record could not be deleted. Retry Delete to finish cleanup: ','Storage မှ ဖိုင်ဖျက်ပြီးပါပြီ။ Database မှတ်တမ်း မဖျက်နိုင်သေးပါ။ Delete ကို ထပ်လုပ်ပါ: ')+dbError.message);
        throw dbError;
      }
      mediaRows = mediaRows.filter(r=>r.id!==id);
      signedUrlCache.delete(row.blob_path);
      videoSources.delete(row.blob_path);
      try{if(window.caches)await (await caches.open(VIDEO_CACHE)).delete('/__festival-video__/'+encodeURIComponent(row.blob_path));}catch(_){}
      lastMediaFetch = Date.now();
      const card = document.getElementById('appDateTime');
      const video = card?.querySelector('.pdk-festival-video');
      if (video?.dataset.festivalMediaId===id) {
        video.pause(); video.removeAttribute('src');
        video.querySelectorAll('source').forEach(source=>source.removeAttribute('src'));
        video.load(); delete video.dataset.festivalManaged; delete video.dataset.festivalMediaId;
        card.classList.remove('has-owner-festival-video','pdk-video-ready','pdk-video-fallback');
        const scene=card.querySelector('.pdk-festival-scene'); if(scene) scene.style.display='';
      }
      alert(t('Video and database record deleted. You can upload a new video for this festival.','Video နှင့် Database မှတ်တမ်းကို ဖျက်ပြီးပါပြီ။ Video အသစ်ပြန်တင်နိုင်ပါပြီ။'));
      await renderManager();
      await syncDateTimeVideo(true);
    } catch (error) {
      console.error('Festival video delete failed:',error);
      if (error && error.message) console.warn(error.message);
    } finally {
      busy = false;
      renderManager();
    }
  }

  async function editManagedVideo(id, year) {
    if (busy) return;
    const row = mediaRows.find(item => item.id === id);
    if (!row) return;
    const events = eventsForYear(year || calendarViewYear || today().year)
      .filter(event => event.kind !== 'holiday' || row.festival_kind === 'holiday');
    const options = events.map(event =>
      '<option value="' + escapeHtml(event.date + '|' + event.title) + '"' +
      (event.date === row.festival_date && event.title === row.festival_name ? ' selected' : '') +
      '>' + escapeHtml(dateLabel(event.date) + ' — ' + event.title) + '</option>'
    ).join('');
    const modal = document.createElement('div');
    modal.id = 'pdkFestivalMediaEdit';
    modal.style.cssText = 'position:fixed;inset:0;z-index:2147483602;display:grid;place-items:center;padding:14px;background:rgba(0,5,15,.88)';
    modal.innerHTML = '<section role="dialog" aria-modal="true" style="width:min(520px,96vw);padding:18px;border-radius:14px;background:#10243a;color:#fff;border:1px solid #ffffff30">' +
      '<h3 style="margin:0 0 12px">' + t('Edit scheduled video','Video အစီအစဉ် ပြင်ဆင်ရန်') + '</h3>' +
      '<label for="pdkFvmEditEvent">' + t('Festival / date','ပွဲတော် / ရက်စွဲ') + '</label>' +
      '<select id="pdkFvmEditEvent" style="width:100%;min-height:44px;margin:7px 0 14px">' + options + '</select>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-cancel>' + t('Cancel','မလုပ်တော့ပါ') + '</button><button type="button" class="gold" data-save>' + t('Save changes','ပြင်ဆင်ချက် သိမ်းမည်') + '</button></div></section>';
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.addEventListener('click', event => { if (event.target === modal || event.target.closest('[data-cancel]')) close(); });
    modal.querySelector('[data-save]').addEventListener('click', async () => {
      if (busy) return;
      const value = modal.querySelector('#pdkFvmEditEvent').value;
      const splitAt = value.indexOf('|');
      if (splitAt < 0) return;
      const date = value.slice(0, splitAt);
      const name = value.slice(splitAt + 1);
      const selected = events.find(event => event.date === date && event.title === name);
      if (!selected) return;
      if (mediaRows.some(item => item.id !== id && item.festival_date === date && item.festival_name === name)) {
        alert(t('A video is already assigned to that festival date.','ထိုပွဲရက်အတွက် Video ရှိပြီးသားဖြစ်သည်။'));
        return;
      }
      busy = true;
      const save = modal.querySelector('[data-save]');
      save.disabled = true;
      save.textContent = t('Saving…','သိမ်းနေသည်…');
      try {
        const { error } = await sb.from('festival_media').update({
          festival_date: date,
          festival_name: name,
          festival_kind: selected.kind || 'festival',
          festival_theme: selected.theme || 'national'
        }).eq('id', id);
        if (error) throw error;
        row.festival_date = date;
        row.festival_name = name;
        row.festival_kind = selected.kind || 'festival';
        row.festival_theme = selected.theme || 'national';
        lastMediaFetch = 0;
        close();
        await renderManager();
        await syncDateTimeVideo(true);
        alert(t('Video schedule updated.','Video အစီအစဉ် ပြင်ဆင်ပြီးပါပြီ။'));
      } catch (error) {
        alert(t('Could not save changes: ','ပြင်ဆင်ချက် မသိမ်းနိုင်ပါ: ') + (error?.message || String(error)));
      } finally {
        busy = false;
        if (modal.isConnected) {
          save.disabled = false;
          save.textContent = t('Save changes','ပြင်ဆင်ချက် သိမ်းမည်');
        }
      }
    });
  }

  async function previewManagedVideo(id) {
    const row = mediaRows.find(r=>r.id===id);
    if (!row) return;
    try {
      const url = await signedUrl(row.blob_path);
      const old = document.getElementById('pdkFestivalManagedPreview');
      if (old) old.remove();
      const modal = document.createElement('div');
      modal.id = 'pdkFestivalManagedPreview';
      modal.innerHTML = '<div class="pdk-fvm-preview-panel"><button type="button" aria-label="Close">×</button><video controls playsinline autoplay muted loop preload="auto"></video><p>'+escapeHtml(row.festival_name)+' · '+escapeHtml(dateLabel(row.festival_date))+'</p></div>';
      modal.querySelector('video').src = url;
      document.body.appendChild(modal);
      const close = () => { modal.querySelector('video').pause(); modal.remove(); };
      modal.querySelector('button').addEventListener('click',close);
      modal.addEventListener('click',e=>{if(e.target===modal)close();});
    } catch (error) { alert(t('Preview failed: ','Preview မရပါ: ')+error.message); }
  }

  function installStyles() {
    if (document.getElementById('pdk-festival-video-manager-css')) return;
    const style = document.createElement('style');
    style.id = 'pdk-festival-video-manager-css';
    style.textContent = `
      #pdkVideoAdjustButton{position:absolute;top:8px;right:8px;z-index:30;padding:5px 9px;border-radius:999px;background:rgba(0,0,0,.68);color:#fff;border:1px solid rgba(255,255,255,.55);font-size:12px;line-height:1.2}
      #pdkVideoAdjuster{position:fixed;inset:0;z-index:2147483605;display:grid;place-items:center;padding:14px;background:rgba(0,5,15,.9);backdrop-filter:blur(8px)}
      #pdkVideoAdjuster .pdk-vadj-panel{width:min(760px,96vw);max-height:92vh;overflow:auto;padding:16px;border-radius:16px;background:#10243a;color:#fff;border:1px solid #ffffff30}
      #pdkVideoAdjuster .pdk-vadj-preview{width:100%;aspect-ratio:3/1;min-height:120px;max-height:260px;overflow:hidden;border-radius:10px;background:#000;touch-action:none;cursor:grab;position:relative}
      #pdkVideoAdjuster .pdk-vadj-preview video{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 50%;pointer-events:none}
      #pdkVideoAdjuster label{display:block;margin:12px 0}
      #pdkVideoAdjuster input[type=range]{width:100%}
      #pdkVideoAdjuster .pdk-vadj-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
      #pdkVideoAdjuster .pdk-vadj-status{min-height:20px;color:#ffd27a}
      #pdkNormalDayVideoModal{display:none;position:fixed;inset:0;z-index:2147483600;align-items:center;justify-content:center;padding:14px;background:rgba(0,5,15,.88);backdrop-filter:blur(8px)}
      #pdkNormalDayVideoModal.open{display:flex}
      #pdkNormalDayVideoModal .pdk-ndv-dialog{width:min(760px,96vw);max-height:92dvh;overflow:auto;padding:18px;border:1px solid rgba(220,190,120,.45);border-radius:16px;background:#10243a;color:#fff;box-shadow:0 20px 70px #0009}
      #pdkNormalDayVideoModal header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
      #pdkNormalDayVideoModal header h2{margin:0 0 6px;font-size:20px}
      #pdkNormalDayVideoModal header p{margin:0 0 14px;font-size:12px;opacity:.78}
      #pdkNormalDayVideoModal [data-ndv-close]{width:38px;height:38px;flex:0 0 38px;border-radius:50%;font-size:24px}
      #pdkNormalDayVideoModal .pdk-ndv-form{display:grid;gap:9px;padding:14px;border:1px solid #ffffff24;border-radius:12px;background:#061629}
      #pdkNormalDayVideoModal label{font-size:13px;font-weight:750;color:#f4d58c}
      #pdkNormalDayVideoModal input{width:100%;min-height:42px;padding:9px;border-radius:9px}
      #pdkNormalDayVideoModal button{min-height:40px;padding:8px 12px;border-radius:9px}
      #pdkNormalDayVideoModal h3{margin:18px 0 8px;font-size:15px}
      #pdkFestivalVideoManager .pdk-fvm-upload{display:grid;gap:9px;max-width:620px;padding:14px;border:1px solid rgba(220,190,120,.28);border-radius:14px;background:rgba(8,24,42,.45)}
      .pdk-fc-year-tools{display:flex;align-items:center;gap:7px}
      .pdk-fc-year-tools button{width:36px;min-width:36px;height:36px;min-height:36px;padding:0;border-radius:10px;font-size:22px;line-height:1}
      .pdk-fc-year-tools .pdk-fc-year{min-width:58px;text-align:center}
      #pdkFestivalVideoManager .pdk-fvm-storage-summary{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0;padding:11px 13px;border:1px solid rgba(220,190,120,.22);border-radius:12px;background:rgba(8,24,42,.35);font-size:12px}
      #pdkFestivalVideoManager .pdk-fvm-storage-summary strong{color:#f4d58c}
      #pdkFestivalVideoManager .pdk-fvm-storage-summary span{font-variant-numeric:tabular-nums;opacity:.85}
      #pdkFestivalVideoManager label{font-size:13px;font-weight:750;color:#f4d58c}
      #pdkFestivalVideoManager input,#pdkFestivalVideoManager select{width:100%;min-height:44px;padding:9px;border-radius:9px}
      #pdkFestivalVideoManager button{min-height:44px;padding:9px 13px;border-radius:10px}
      #pdkFestivalVideoManager button:disabled{opacity:.45;cursor:not-allowed}
      #pdkFestivalVideoManager .pdk-fvm-progress{display:grid;gap:6px}
      #pdkFestivalVideoManager .pdk-fvm-progress[hidden]{display:none}
      #pdkFestivalVideoManager .pdk-fvm-progress-track{height:9px;overflow:hidden;border-radius:99px;background:rgba(255,255,255,.14)}
      #pdkFestivalVideoManager .pdk-fvm-progress-track span{display:block;width:0;height:100%;border-radius:inherit;background:linear-gradient(90deg,#d7a84e,#f6df9a);transition:width .18s ease}
      #pdkFestivalVideoManager .pdk-fvm-progress small{font-size:11px;opacity:.8;font-variant-numeric:tabular-nums}
      .pdk-fvm-note{font-size:12px;opacity:.78;margin:0}
      .pdk-fvm-list{display:grid;gap:8px;margin-top:14px}
      .pdk-fvm-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid rgba(220,190,120,.22);border-radius:12px}
      .pdk-fvm-item strong,.pdk-fvm-item small{display:block}.pdk-fvm-item small{font-size:11px;opacity:.72;margin-top:4px}
      .pdk-fvm-actions{display:flex;gap:7px;flex-wrap:wrap}.pdk-fvm-actions .danger{background:#8e2b35;color:white}
      #pdkFestivalManagedPreview{position:fixed;inset:0;z-index:2147483601;display:grid;place-items:center;padding:12px;background:rgba(0,5,15,.94)}
      #pdkFestivalManagedPreview .pdk-fvm-preview-panel{position:relative;width:min(1000px,96vw);background:#030711;padding:12px;border-radius:14px}
      #pdkFestivalManagedPreview video{width:100%;max-height:76dvh;object-fit:contain}
      #pdkFestivalManagedPreview button{position:absolute;right:18px;top:18px;z-index:2;width:44px;height:44px;border-radius:50%;font-size:25px}
      #pdkFestivalManagedPreview p{color:#fff;text-align:center}
      #appDateTime.has-owner-festival-video .pdk-festival-video{display:block!important;opacity:1!important;visibility:visible!important;z-index:2;object-fit:cover}
      #appDateTime.has-owner-festival-video .pdk-festival-scene{display:none!important}
      #appDateTime.has-owner-festival-video.pdk-video-fallback .pdk-festival-video{display:none!important}
      #appDateTime.has-owner-festival-video.pdk-video-fallback .pdk-festival-scene{display:block!important;opacity:1!important;visibility:visible!important}
      @media(max-width:560px){.pdk-fvm-item{align-items:flex-start;flex-direction:column}.pdk-fvm-actions{width:100%}.pdk-fvm-actions button{flex:1}}
    `;
    document.head.appendChild(style);
  }

  function boot() {
    installStyles();
    window.__pdkSyncDateTimeVideo = () => syncDateTimeVideo(true);
    window.addEventListener('pdk-owner-normal-video-toggle',()=>syncDateTimeVideo(true));
    seed2027 = Array.isArray(window.__pdkThailandFestivalEvents) ? window.__pdkThailandFestivalEvents.map(e=>({...e})) : [];
    lastCalendarYear = today().year;
    // Staff and Event Staff pages do not include the Owner calendar script.
    // Seed their date lookup here so the same festival footage works on every role.
    setGlobalEvents(eventsForYear(lastCalendarYear));
    if (typeof window.renderThailandFestivalCalendar === 'function') {
      window.renderThailandFestivalCalendar = renderCalendar;
    }
    const holidayLabel=document.getElementById('appHolidayValue');
    if(holidayLabel){new MutationObserver(()=>{const selected=activeDateAndTitle();const row=mediaRows.find(x=>x.festival_date===selected.date&&(selected.title?x.festival_name===selected.title:true))||mediaRows.find(x=>x.festival_date===selected.date);if(row&&(holidayLabel.textContent!==row.festival_name||holidayLabel.hidden)){holidayLabel.textContent=row.festival_name;holidayLabel.hidden=false;holidayLabel.classList.add('is-special');holidayLabel.classList.remove('is-holiday');}}).observe(holidayLabel,{childList:true,characterData:true,subtree:true});}
    if (sb && sb.auth) {
      sb.auth.onAuthStateChange((event) => {
        mediaRows = [];
        lastMediaFetch = 0;
        if (event === 'SIGNED_OUT') {
          if (authReadyPoll) clearInterval(authReadyPoll);
          authReadyPoll = null;
          return;
        }
        requestAnimationFrame(syncWhenAuthenticated);
      });
    }
    setInterval(()=>{
      syncDateTimeVideo(false);
      const yearNow=today().year;
      const root=document.getElementById('pageContent');
      if(yearNow!==lastCalendarYear){lastCalendarYear=yearNow;if(root&&root.dataset.uiPage==='festivals')renderCalendar();}
    },15000);
    window.addEventListener('focus',()=>syncDateTimeVideo(true));
    document.addEventListener('click',event=>{
      if(event.target.closest('[data-fc-datetime-preview]')) setTimeout(()=>syncDateTimeVideo(true),120);
      if(event.target.closest('[data-fc-close],.pdk-fc-close')) setTimeout(()=>syncDateTimeVideo(true),180);
    });
    // Start the session-ready watcher immediately; video lookup begins as soon as
    // the existing Owner/Staff login flow sets currentUser, without waiting 15s.
    warmMediaConnections();
    // Protect an active upload from accidental navigation/reload. If the browser
    // or another page handler tries to refresh, the user gets a leave-page prompt
    // instead of silently losing the in-flight video upload.
    window.addEventListener('beforeunload', event => {
      if (!busy) return;
      event.preventDefault();
      event.returnValue = '';
    });
    requestAnimationFrame(syncWhenAuthenticated);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
/* v4 visibility fix: keep the selected MP4 visible for every festival theme.
   The legacy Loy-Krathong-only CSS used !important and hid other festival videos. */
(function(){
  if(document.getElementById('pdk-festival-video-visibility-fix-v4')) return;
  const style=document.createElement('style');
  style.id='pdk-festival-video-visibility-fix-v4';
  style.textContent=
    'html body #appDateTime.has-owner-festival-video:not(.pdk-video-fallback) video.pdk-festival-video{display:block!important;visibility:visible!important;opacity:1!important;z-index:5!important}'+
    'html body #appDateTime.has-owner-festival-video:not(.pdk-video-fallback) .pdk-festival-scene{display:none!important}'+
    'html body #appDateTime.has-owner-festival-video.pdk-video-fallback video.pdk-festival-video{display:none!important}'+
    'html body #appDateTime.has-owner-festival-video.pdk-video-fallback .pdk-festival-scene{display:block!important;visibility:visible!important;opacity:1!important}';
  (document.head||document.documentElement).appendChild(style);
})();
