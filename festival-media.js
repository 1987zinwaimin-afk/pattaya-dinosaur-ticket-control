/* Pattaya Dinosaur Kingdom — annual festival calendar + private festival video manager.
 * Additive module. Existing authentication, ticketing and sales code is not modified.
 */
(function () {
  'use strict';

  const BUCKET = 'festival-videos';
  const MAX_BYTES = 50 * 1024 * 1024;
  const TZ = 'Asia/Bangkok';
  const signedUrlCache = new Map();
  let mediaRows = [];
  let seed2027 = [];
  let lastCalendarYear = null;
  let lastMediaFetch = 0;
  let busy = false;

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
    const {data,error} = await sb.from('festival_media')
      .select('id,festival_date,festival_name,festival_kind,festival_theme,display_time,blob_path,content_type,file_size_bytes')
      .order('festival_date',{ascending:true});
    if (error) throw error;
    mediaRows = data || [];
    lastMediaFetch = Date.now();
    return mediaRows;
  }

  async function signedUrl(path) {
    const cached = signedUrlCache.get(path);
    if (cached && cached.expires > Date.now()) return cached.url;
    const {data,error} = await sb.storage.from(BUCKET).createSignedUrl(path,3600);
    if (error) throw error;
    signedUrlCache.set(path,{url:data.signedUrl,expires:Date.now()+3300000});
    return data.signedUrl;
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
    if (title.includes('new year')) return '/Happy%20NewYear%E2%80%99s.mp4';
    if (title.includes('loy krathong')) return '/Loy%20Krathong%20Festival.mp4';
    // PDK.mp4 was removed from the current main branch. Reuse the verified
    // immutable production artifact from the last deployment that contained it.
    return '';
  }

  function bindVideoPlayback(card, video) {
    if (video.dataset.festivalPlaybackBound) return;
    video.addEventListener('playing',()=>card.classList.add('pdk-video-ready'));
    video.addEventListener('error',()=>card.classList.add('pdk-video-fallback'));
    video.dataset.festivalPlaybackBound='1';
  }

  async function syncDateTimeVideo(force) {
    const card = document.getElementById('appDateTime');
    if (!card || !currentUser) return;
    const selected = activeDateAndTitle();
    try {
      const rows = await fetchMedia(!!force);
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
        ? rows.find(x => x.festival_date === selected.date && x.festival_name === selected.title && x.festival_kind !== 'normal')
        : (normalRows.find(x => x.festival_date === selected.date)
          || normalRows.find(x => x.festival_date <= selected.date)
          || normalRows[0]);
      const video = card.querySelector('.pdk-festival-video');
      if (!video) return;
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
          card.classList.remove('has-owner-festival-video','pdk-video-ready','pdk-video-fallback');
          if (scene) scene.style.display = '';
          if (holidayLabel) holidayLabel.hidden = true;
          return;
        }

        const url = builtInVideoForEvent(event);
        if (!url) {
          video.pause();
          video.removeAttribute('autoplay');
          video.setAttribute('preload','none');
          if (source) source.removeAttribute('src'); else video.removeAttribute('src');
          video.load();
          delete video.dataset.festivalManaged;
          delete video.dataset.festivalMediaId;
          delete video.dataset.festivalBuiltin;
          card.classList.remove('has-owner-festival-video','pdk-video-ready','pdk-video-fallback');
          if (scene) scene.style.display = '';
          if (holidayLabel) {
            holidayLabel.textContent = t('No video uploaded · ','Video မတင်ရသေးပါ · ')+event.title;
            holidayLabel.hidden = false;
            holidayLabel.classList.add('is-special');
            holidayLabel.classList.remove('is-holiday');
          }
          return;
        }
        if (current !== url) {
          card.classList.remove('pdk-video-ready','pdk-video-fallback');
          bindVideoPlayback(card,video);
          video.pause();
          if (source) source.src = url; else video.src = url;
          delete video.dataset.festivalManaged;
          delete video.dataset.festivalMediaId;
          video.dataset.festivalBuiltin = '1';
          video.setAttribute('preload','auto');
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

      const url = await signedUrl(row.blob_path);
      if(holidayLabel){holidayLabel.textContent=row.festival_name;holidayLabel.hidden=false;holidayLabel.classList.add('is-special');holidayLabel.classList.remove('is-holiday');}
      if (current !== url) {
        card.classList.remove('pdk-video-ready','pdk-video-fallback');
        bindVideoPlayback(card,video);
        video.pause();
        if (source) source.src = url; else video.src = url;
        delete video.dataset.festivalBuiltin;
        video.dataset.festivalManaged = '1';
        video.dataset.festivalMediaId = row.id;
        video.setAttribute('preload','auto');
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
    const year = p.year;
    const all = currentEvents();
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
    const upcoming = all.filter(e=>e.date>=p.key).slice(0,8);
    root.innerHTML = '<div class="pdk-festival-calendar"><section class="panel"><div class="pdk-fc-head"><div><h2>🎉 '+t('Thailand Festival Calendar','ထိုင်းနိုင်ငံ၏ နေ့ထူးနေ့မြတ် ပြက္ခဒိန်')+'</h2><p>'+t('From this month to the end of '+year,'ယခုလမှ '+year+' နှစ်ကုန်အထိ')+'</p></div><span class="pdk-fc-year">'+year+'</span></div><div class="pdk-fc-summary"><div><b>'+months.length+'</b><span>'+t('Months','လ')+'</span></div><div><b>'+new Set(all.map(e=>e.date)).size+'</b><span>'+t('Festival dates','ပွဲရက်များ')+'</span></div><div><b>'+all.length+'</b><span>'+t('Events','ပွဲများ')+'</span></div></div></section><section class="panel"><h3>✨ '+t('Upcoming festivals','လာမည့်ပွဲတော်များ')+'</h3><div class="pdk-fc-upcoming">'+upcoming.map(e=>'<div class="pdk-fc-upcoming-item"><div class="pdk-fc-upcoming-date">'+dateLabel(e.date)+'</div><div><strong>'+escapeHtml(e.icon+' '+e.title)+'</strong><small>'+escapeHtml(e.kind+' · '+e.status)+'</small></div></div>').join('')+'</div></section><div class="pdk-fc-months">'+monthHtml+'</div><section class="panel" id="pdkFestivalVideoManager"><h3>🎬 '+t('Festival Video Manager','ပွဲတော် Video စီမံခန့်ခွဲမှု')+'</h3><p class="subtle">'+t('Upload one video for each festival. Preview before the date; it will play automatically on the festival date.','ပွဲတစ်ခုချင်းစီအတွက် Video တင်နိုင်ပြီး ပွဲရက်မတိုင်မီ Preview ကြည့်နိုင်ပါသည်။ ပွဲရက်ရောက်လျှင် အလိုအလျောက် ပြသပါမည်။')+'</p><div id="pdkFestivalVideoManagerBody"><p>'+t('Loading festival videos…','Festival Video များ ဖတ်နေသည်…')+'</p></div></section></div>';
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
      const events = currentEvents();
      const options = events.map(e => '<option value="'+escapeHtml(e.date+'|'+e.title)+'">'+escapeHtml(dateLabel(e.date)+' — '+e.title)+'</option>').join('');
      const existing = rows.filter(r => r.festival_kind !== 'normal' && r.festival_date.slice(0,4) === String(today().year));
      host.innerHTML = '<div class="pdk-fvm-upload"><label for="pdkFestivalChoice">'+t('Festival / date','ပွဲတော် / ရက်စွဲ')+'</label><select id="pdkFestivalChoice">'+options+'</select><label for="pdkFestivalFile">'+t('Video file (MP4, WebM, MOV · auto-compress over 50 MB)','Video ဖိုင် (MP4, WebM, MOV · 50 MB ကျော်လျှင် အလိုအလျောက်ချုံ့မည်)')+'</label><input id="pdkFestivalFile" type="file" accept="video/*,.mp4,.webm,.mov,.m4v"><button type="button" id="pdkFestivalUploadBtn" class="gold">'+t('＋ Upload Video','＋ Video တင်မည်')+'</button><p class="pdk-fvm-note">'+t('Only the Owner can upload or delete. Staff can view the scheduled video in Date & Time.','Owner သာ Upload / Delete လုပ်နိုင်ပြီး Staff များက Date & Time တွင် ကြည့်ရှုနိုင်ပါသည်။')+'</p></div><div class="pdk-fvm-list">'+(existing.length?existing.map(r=>'<article class="pdk-fvm-item"><div><strong>'+escapeHtml(r.festival_name)+'</strong><small>'+escapeHtml(dateLabel(r.festival_date))+' · '+(r.file_size_bytes/1048576).toFixed(1)+' MB</small></div><div class="pdk-fvm-actions"><button type="button" data-fvm-preview="'+escapeHtml(r.id)+'">'+t('▶ Preview','▶ ကြိုကြည့်')+'</button><button type="button" class="danger" data-fvm-delete="'+escapeHtml(r.id)+'">'+t('Delete','ဖျက်မည်')+'</button></div></article>').join(''):'<p>'+t('No videos uploaded for this year yet.','ယခုနှစ်အတွက် Video မတင်ရသေးပါ။')+'</p>')+'</div>';
      const select = host.querySelector('#pdkFestivalChoice');
      if (select) {
        const current = select.value;
        const selectedRow = existing.find(r=>r.festival_date+'|'+r.festival_name===current);
        if (selectedRow) host.querySelector('#pdkFestivalUploadBtn').disabled = true;
      }
      host.querySelector('#pdkFestivalUploadBtn')?.addEventListener('click',uploadVideo);
      host.querySelectorAll('[data-fvm-preview]').forEach(btn=>btn.addEventListener('click',()=>previewManagedVideo(btn.dataset.fvmPreview)));
      host.querySelectorAll('[data-fvm-delete]').forEach(btn=>btn.addEventListener('click',()=>deleteManagedVideo(btn.dataset.fvmDelete)));
      const refreshUploadButton = () => {
        const choice = host.querySelector('#pdkFestivalChoice')?.value || '';
        const row = existing.find(r=>r.festival_date+'|'+r.festival_name===choice);
        const button = host.querySelector('#pdkFestivalUploadBtn');
        if (button) button.disabled = !!row || busy;
      };
      select?.addEventListener('change',refreshUploadButton);
      refreshUploadButton();
    } catch (error) {
      host.innerHTML = '<p role="alert">'+t('Could not load festival media: ','Festival Video များ ဖတ်မရပါ: ')+escapeHtml(error.message)+'</p>';
    }
  }

  function installFestivalDateUploadPopup() {
    const original = window.openThailandFestivalDate;
    if (typeof original !== 'function' || original.__pdkDateUploadWrapped) return;

    const wrapped = function(date) {
      const result = original.apply(this, arguments);
      const dialog = document.getElementById('pdkThailandFestivalModal');
      const body = dialog && dialog.querySelector('.pdk-fc-modal-body');
      if (!dialog || !body || currentRole !== 'owner') return result;
      if (dialog.querySelector('.pdk-fvm-date-upload')) return result;

      const events = (window.__pdkThailandFestivalLookup || {})[date] || [];
      if (!events.length) return result;

      const panel = document.createElement('section');
      panel.className = 'pdk-fvm-date-upload';
      panel.innerHTML = '<h3>🎬 '+t('Festival video for this date','ဤပွဲနေ့အတွက် Video')+'</h3>' +
        '<p class="pdk-fvm-note">'+t('Choose a video for each festival below. It is saved to cloud storage and scheduled for the selected date.','အောက်ပါပွဲတစ်ခုချင်းစီအတွက် Video ရွေးပါ။ Cloud ထဲသိမ်းပြီး သတ်မှတ်ရက်တွင် အလိုအလျောက်ပြသပါမည်။')+'</p>' +
        '<div class="pdk-fvm-date-list"><p>'+t('Checking uploaded videos…','တင်ထားသော Video များကို စစ်ဆေးနေသည်…')+'</p></div>';
      const actionRow = body.querySelector('[data-fc-datetime-preview]')?.parentElement;
      body.insertBefore(panel, actionRow || null);

      const list = panel.querySelector('.pdk-fvm-date-list');
      const accept = 'video/*,.mp4,.webm,.mov,.m4v';

      let dateUploadInProgress = false;
      let filePickerActive = false;
      let activePickerInput = null;
      let pickerReturnCheckScheduled = false;
      let pickerReturnListenersBound = false;
      // Keep the selected File in memory and IndexedDB. Android may recreate the
      // modal or reload the page while returning from the system document picker.
      const selectedFiles = window.__pdkFestivalPendingFiles || (window.__pdkFestivalPendingFiles = new Map());
      const fileKey = index => date+'|'+index;
      const pendingDbName = 'pdk-festival-pending-files-v1';
      let pendingDbPromise = null;
      const openPendingDb = () => {
        if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB is unavailable'));
        if (!pendingDbPromise) pendingDbPromise = new Promise((resolve,reject) => {
          const request = indexedDB.open(pendingDbName,1);
          request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains('files')) request.result.createObjectStore('files',{keyPath:'key'});
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error || new Error('Could not open pending video storage'));
          request.onblocked = () => reject(new Error('Pending video storage is blocked'));
        });
        return pendingDbPromise;
      };
      const savePendingFile = async (key,file) => {
        try {
          const db = await openPendingDb();
          await new Promise((resolve,reject) => {
            const tx = db.transaction('files','readwrite');
            tx.objectStore('files').put({key,file,name:file.name,size:file.size,type:file.type,savedAt:Date.now()});
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error || new Error('Could not save selected video'));
            tx.onabort = () => reject(tx.error || new Error('Saving selected video was aborted'));
          });
        } catch (error) { console.warn('Could not persist selected festival video:',error); }
      };
      const readPendingFile = async key => {
        try {
          const db = await openPendingDb();
          return await new Promise((resolve,reject) => {
            const tx = db.transaction('files','readonly');
            const request = tx.objectStore('files').get(key);
            request.onsuccess = () => resolve(request.result?.file || null);
            request.onerror = () => reject(request.error || new Error('Could not restore selected video'));
          });
        } catch (error) { console.warn('Could not restore pending festival video:',error); return null; }
      };
      const deletePendingFile = async key => {
        try {
          const db = await openPendingDb();
          await new Promise((resolve,reject) => {
            const tx = db.transaction('files','readwrite');
            tx.objectStore('files').delete(key);
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error || new Error('Could not clear uploaded video selection'));
          });
        } catch (error) { console.warn('Could not clear pending festival video:',error); }
      };
      let paintVersion = 0;
      const paint = async () => {
        const thisPaint = ++paintVersion;
        try {
          const rows = await fetchMedia(true);
          await Promise.all(events.map(async (_event,index) => {
            const key = fileKey(index);
            if (!selectedFiles.has(key)) {
              const restored = await readPendingFile(key);
              if (restored) selectedFiles.set(key,restored);
            }
          }));
          // Never replace the native input while the system picker is active.
          if (dateUploadInProgress || filePickerActive || thisPaint !== paintVersion || !list.isConnected) return;
          list.innerHTML = events.map((event,index) => {
            const row = rows.find(item => item.festival_date === date && item.festival_name === event.title && item.festival_kind !== 'normal');
            const pendingFile = selectedFiles.get(fileKey(index));
            return '<article class="pdk-fvm-date-item" data-date-event="'+index+'">' +
              '<div class="pdk-fvm-date-copy"><strong>'+escapeHtml(event.icon+' '+event.title)+'</strong><small>'+escapeHtml(dateLabel(date))+'</small></div>' +
              (row
                ? '<span class="pdk-fvm-date-status">'+t('Video uploaded','Video တင်ပြီး')+'</span><div class="pdk-fvm-actions"><button type="button" data-date-preview="'+escapeHtml(row.id)+'">'+t('▶ Preview','▶ ကြိုကြည့်')+'</button><button type="button" class="danger" data-date-delete="'+escapeHtml(row.id)+'">'+t('Delete','ဖျက်မည်')+'</button></div>'
                : '<label class="pdk-fvm-native-picker">'+t('Video file','Video ဖိုင်')+'<input type="file" accept="'+accept+'" data-date-file="'+index+'" aria-label="'+escapeHtml(t('Choose festival video','ပွဲတော် Video ရွေးရန်'))+'"></label><button type="button" class="gold" data-date-upload="'+index+'">'+t('＋ Upload Video','＋ Video တင်မည်')+'</button><small class="pdk-fvm-date-status" data-date-status="'+index+'">'+(pendingFile ? t('Selected: ','ရွေးထားသည်: ')+escapeHtml(pendingFile.name)+' · '+(pendingFile.size/1048576).toFixed(1)+' MB · '+t('Ready to upload','Upload တင်ရန် အသင့်ဖြစ်ပါပြီ') : t('Choose a video file, then press Upload · Auto-compress over 50 MB','Video ဖိုင်ရွေးပြီး Upload နှိပ်ပါ · 50 MB ကျော်လျှင် အလိုအလျောက်ချုံ့မည်'))+'</small>') +
              '</article>';
          }).join('');

          list.querySelectorAll('[data-date-file]').forEach(input => {
            input.addEventListener('click',event=>{
              event.stopPropagation();
              filePickerActive = true;
              activePickerInput = input;
            });
            input.addEventListener('change',async()=>{
              const index = Number(input.dataset.dateFile);
              const file = input.files?.item(0);
              if (file) {
                selectedFiles.set(fileKey(index),file);
                await savePendingFile(fileKey(index),file);
                const status = list.querySelector('[data-date-status="'+index+'"]');
                if (status) status.textContent = t('Selected: ','ရွေးထားသည်: ')+file.name+' · '+(file.size/1048576).toFixed(1)+' MB · '+t('Ready to upload','Upload တင်ရန် အသင့်ဖြစ်ပါပြီ');
              }
              filePickerActive = false;
              activePickerInput = null;
              if (!dateUploadInProgress && list.isConnected) await paint();
            });
            input.addEventListener('cancel',()=>{
              filePickerActive = false;
              activePickerInput = null;
            });
          });
          list.querySelectorAll('[data-date-upload]').forEach(button => {
            button.addEventListener('click',async event=>{
              event.preventDefault();
              event.stopPropagation();
              if (dateUploadInProgress || busy) return;
              const index=Number(button.dataset.dateUpload);
              const input=list.querySelector('[data-date-file="'+index+'"]');
              const file=selectedFiles.get(fileKey(index)) || input?.files?.item(0);
              const festival=events[index];
              const status=list.querySelector('[data-date-status="'+index+'"]');
              if (!festival || !file) {
                if(status) status.textContent=t('Choose a video file first.','အရင်ဆုံး Video ဖိုင်ရွေးပါ။');
                return;
              }
              dateUploadInProgress=true;
              paintVersion++;
              button.disabled=true;
              const originalText=button.textContent;
              if(status) status.textContent=t('Selected: ','ရွေးထားသည်: ')+file.name+' · '+(file.size/1048576).toFixed(1)+' MB · '+t('Upload starting…','Upload စတင်နေသည်…');
              try {
                const ok=await uploadVideo(file,date+'|'+festival.title,button);
                if(ok) {
                  if(status) status.textContent=t('Upload complete.','Upload ပြီးပါပြီ။');
                  input.value='';
                  selectedFiles.delete(fileKey(index));
                  await deletePendingFile(fileKey(index));
                } else if(status) {
                  status.textContent=t('Upload failed. Check the error message, then try again.','Upload မအောင်မြင်ပါ။ အမှားစာကိုစစ်ပြီး ပြန်ကြိုးစားပါ။');
                }
              } catch(error) {
                console.error('Festival date video upload failed:',error);
                if(status) status.textContent=t('Upload error: ','Upload အမှား: ')+error.message;
              } finally {
                dateUploadInProgress=false;
                if(button.isConnected) { button.disabled=false; button.textContent=originalText; }
                if(list.isConnected) await paint();
              }
            });
          });
          list.querySelectorAll('[data-date-preview]').forEach(button => {
            button.addEventListener('click',() => previewManagedVideo(button.dataset.datePreview));
          });
          list.querySelectorAll('[data-date-delete]').forEach(button => {
            button.addEventListener('click',async () => {
              await deleteManagedVideo(button.dataset.dateDelete);
              await paint();
            });
          });
        } catch (error) {
          list.innerHTML = '<p role="alert">'+t('Could not load this date’s videos: ','ဤရက်၏ Video များကို ဖတ်မရပါ: ')+escapeHtml(error.message)+'</p>';
        }
      };

      // Android can fire window focus before the file input's change event.
      // Wait briefly, inspect the original input, and never repaint an empty input:
      // the still-pending change event must be allowed to arrive on that same node.
      const recoverPickerReturn = () => {
        const input = activePickerInput;
        if (!input || pickerReturnCheckScheduled) return;
        pickerReturnCheckScheduled = true;
        setTimeout(async()=>{
          pickerReturnCheckScheduled = false;
          if (activePickerInput !== input) return;
          const file = input.files?.item(0);
          if (file) {
            const index = Number(input.dataset.dateFile);
            selectedFiles.set(fileKey(index),file);
            await savePendingFile(fileKey(index),file);
            filePickerActive = false;
            activePickerInput = null;
            // Do not repaint here. Android may expose input.files before it
            // dispatches the native change event. Repainting would detach the
            // original input and swallow that delayed change event.
            const status = list.querySelector('[data-date-status="'+index+'"]');
            if (status) status.textContent = t('Selected: ','ရွေးထားသည်: ')+file.name+' · '+(file.size/1048576).toFixed(1)+' MB · '+t('Ready to upload','Upload တင်ရန် အသင့်ဖြစ်ပါပြီ');
          } else {
            // Picker was likely cancelled or its change event is still pending.
            // Keep the original input attached so a late change event is not lost.
            filePickerActive = false;
            activePickerInput = null;
          }
        },1800);
      };
      if (!pickerReturnListenersBound) {
        window.addEventListener('focus',recoverPickerReturn);
        document.addEventListener('visibilitychange',()=>{if(!document.hidden)recoverPickerReturn();});
        pickerReturnListenersBound = true;
      }
      paint();
      return result;
    };
    wrapped.__pdkDateUploadWrapped = true;
    window.openThailandFestivalDate = wrapped;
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
        '<div class="pdk-ndv-form"><p class="pdk-fvm-note">'+t('Upload one default video. It will play on every ordinary day automatically; festival videos always take priority.','ပုံမှန်ရက်အားလုံးအတွက် Video တစ်ခုသာ တင်ပါ။ ပွဲရက်များတွင် သက်ဆိုင်ရာပွဲ Video က ဦးစားပေးပြသပါမည်။')+'</p><label for="pdkNormalDayFile">'+t('Video file (MP4, WebM, MOV · auto-compress over 50 MB)','Video ဖိုင် (MP4, WebM, MOV · 50 MB ကျော်လျှင် အလိုအလျောက်ချုံ့မည်)')+'</label><input id="pdkNormalDayFile" type="file" accept="video/mp4,video/webm,video/quicktime"><button type="button" class="gold" id="pdkNormalDayUploadBtn">'+t('＋ Upload Default Normal-day Video','＋ ပုံမှန်ရက်အတွက် Video တင်မည်')+'</button><p class="pdk-fvm-note">'+t('One default video is used for all non-festival dates. Delete it before replacing.','ပွဲမရှိသော ပုံမှန်ရက်အားလုံးတွင် Video တစ်ခုတည်းကို အသုံးပြုပါမည်။ အစားထိုးရန် အဟောင်းကို ဖျက်ပါ။')+'</p></div>' +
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


  // Compress oversized videos locally in the browser before sending them to
  // Supabase. This avoids uploading the original multi-hundred-MB file.
  async function compressVideoIfNeeded(file, onProgress) {
    if (file.size <= MAX_BYTES) return file;
    const MAX_INPUT_BYTES = 500 * 1024 * 1024;
    if (file.size > MAX_INPUT_BYTES) {
      throw new Error(t('This video is over 500 MB. Please trim it to 500 MB or less, then retry.','ဤ Video သည် 500 MB ကျော်နေပါသည်။ 500 MB အောက်ဖြစ်အောင် အပိုင်းဖြတ်ပြီး ပြန်တင်ပါ။'));
    }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      throw new Error(t('Automatic compression is not supported by this browser. Try Chrome or choose a smaller video.','ဤ Browser တွင် Auto Compression မရနိုင်ပါ။ Chrome ဖြင့်စမ်းပါ သို့မဟုတ် ဖိုင်သေးသေးရွေးပါ။'));
    }
    onProgress?.(t('Preparing video compression…','Video ချုံ့ရန် ပြင်ဆင်နေသည်…'));
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;
    let recorder;
    let stream;
    try {
      await new Promise((resolve,reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = () => reject(new Error(t('This video cannot be decoded on this device.','ဤစက်တွင် Video ဖိုင်ကို ဖတ်မရပါ။')));
      });
      const duration = Number(video.duration);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 1800) {
        throw new Error(t('Video duration must be 30 minutes or less for automatic compression.','Auto ချုံ့ရန် Video ကြာချိန်သည် မိနစ် 30 အောက် ဖြစ်ရပါမည်။'));
      }
      const scale = Math.min(1,1280 / Math.max(video.videoWidth,video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(2,Math.round(video.videoWidth * scale / 2) * 2);
      canvas.height = Math.max(2,Math.round(video.videoHeight * scale / 2) * 2);
      const context = canvas.getContext('2d',{alpha:false});
      if (!context) throw new Error('Video compression canvas is unavailable.');
      const videoStream = canvas.captureStream(24);
      const capture = video.captureStream || video.webkitCaptureStream;
      const sourceStream = capture ? capture.call(video) : null;
      const tracks = [...videoStream.getVideoTracks(),...(sourceStream ? sourceStream.getAudioTracks() : [])];
      stream = new MediaStream(tracks);
      const durationSeconds = Math.max(1,duration);
      const audioRate = sourceStream && sourceStream.getAudioTracks().length ? 96000 : 0;
      const targetTotalRate = Math.floor((46 * 1024 * 1024 * 8) / durationSeconds);
      const videoRate = Math.max(220000,Math.min(1400000,targetTotalRate-audioRate));
      const mimeCandidates = ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'];
      const mimeType = mimeCandidates.find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error(t('This browser cannot encode a compressed video format. Try Chrome on Android or Safari on iPhone.','ဤ Browser တွင် ချုံ့ထားသော Video Format မထုတ်နိုင်ပါ။ Android တွင် Chrome သို့မဟုတ် iPhone တွင် Safari ဖြင့်စမ်းပါ။'));
      const chunks = [];
      recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond:videoRate,audioBitsPerSecond:audioRate || 64000});
      const stopped = new Promise((resolve,reject) => {
        recorder.ondataavailable = event => { if (event.data && event.data.size) chunks.push(event.data); };
        recorder.onerror = event => reject(event.error || new Error('Video compression failed.'));
        recorder.onstop = resolve;
      });
      const drawFrame = () => {
        if (recorder.state !== 'recording') return;
        try { context.drawImage(video,0,0,canvas.width,canvas.height); } catch (_) {}
        onProgress?.(t('Compressing video… ','Video ချုံ့နေသည်… ')+Math.min(99,Math.floor(video.currentTime/durationSeconds*100))+'%');
        if (!video.ended) requestAnimationFrame(drawFrame);
      };
      recorder.start(1000);
      await video.play();
      drawFrame();
      await new Promise(resolve => { video.addEventListener('ended',resolve,{once:true}); });
      if (recorder.state !== 'inactive') recorder.stop();
      await stopped;
      const outputType = recorder.mimeType || mimeType;
      const extension = outputType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks,{type:outputType});
      if (!blob.size) throw new Error(t('Compression produced an empty video.','Video ချုံ့ပြီး ဖိုင်အလွတ်ဖြစ်နေပါသည်။'));
      if (blob.size > MAX_BYTES) {
        throw new Error(t('The compressed video is still over 50 MB. Please trim the video length and retry.','ချုံ့ပြီးသော်လည်း 50 MB ကျော်နေသေးပါသည်။ Video ကြာချိန်ကို ဖြတ်တောက်ပြီး ပြန်တင်ပါ။'));
      }
      onProgress?.(t('Compression complete · ','ချုံ့ပြီးပါပြီ · ')+(blob.size/1048576).toFixed(1)+' MB');
      const baseName = file.name.replace(/\.[^.]+$/,'');
      return new File([blob],baseName+'.'+extension,{type:outputType,lastModified:Date.now()});
    } finally {
      try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (_) {}
      try { stream?.getTracks().forEach(track=>track.stop()); } catch (_) {}
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function uploadVideo(fileOverride, choiceOverride, buttonOverride) {
    if (busy) return false;
    if (!currentUser || currentRole !== 'owner') { alert(t('Owner access required.','Owner ခွင့်ပြုချက်လိုအပ်ပါသည်။')); return false; }
    const host = document.getElementById('pdkFestivalVideoManagerBody');
    const suppliedFile = fileOverride && typeof fileOverride.size === 'number' && typeof fileOverride.name === 'string';
    const choice = typeof choiceOverride === 'string'
      ? choiceOverride
      : (host?.querySelector('#pdkFestivalChoice')?.value || '');
    const file = suppliedFile ? fileOverride : host?.querySelector('#pdkFestivalFile')?.files?.[0];
    if (!choice || !file) {
      alert(t('Choose a date and a video file.','ရက်စွဲနှင့် Video ဖိုင်ကို ရွေးပါ။'));
      return false;
    }
    const extension = String(file.name || '').split('.').pop().toLowerCase();
    const mimeByExtension = {mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime'};
    const originalContentType = /^video\/(mp4|webm|quicktime)$/.test(file.type || '')
      ? file.type : (mimeByExtension[extension] || '');
    if (!originalContentType) {
      alert(t('Choose an MP4, WebM or MOV video.','MP4, WebM သို့မဟုတ် MOV Video ကို ရွေးပါ။')); return false;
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
    const button = buttonOverride || (isNormalDayUpload
      ? (document.getElementById('pdkNormalDayUploadBtn') || host?.querySelector('#pdkFestivalUploadBtn'))
      : host?.querySelector('#pdkFestivalUploadBtn'));
    const originalButtonText = button?.textContent || '';
    if (button) { button.disabled = true; button.textContent = file.size > MAX_BYTES ? t('Compressing…','ချုံ့နေသည်…') : t('Uploading…','တင်နေသည်…'); }
    let uploadedPath = '';
    try {
      const uploadFile = await compressVideoIfNeeded(file,message => {
        if (button) button.textContent = message;
      });
      const contentType = uploadFile.type || originalContentType;
      if (uploadFile.size > MAX_BYTES) throw new Error(t('The video must be 50 MB or smaller after compression.','ချုံ့ပြီးနောက် Video သည် 50 MB အောက် ဖြစ်ရပါမည်။'));
      const safeName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90) || 'festival-video.mp4';
      const uniqueId = window.crypto && typeof window.crypto.randomUUID === 'function'
        ? window.crypto.randomUUID()
        : (Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12));
      const path = date+'/'+uniqueId+'-'+safeName;
      uploadedPath = path;
      const {data:{session},error:sessionError} = await sb.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session?.access_token) throw new Error('Your login session expired. Sign in again and retry.');
      const tus = await loadTusClient();
      if (button) button.textContent = t('Uploading…','တင်နေသည်…');
      await new Promise((resolve,reject)=>{
        let tusUpload;
        tusUpload = new tus.Upload(uploadFile,{
          endpoint:'https://tlefnqzpilajeuyysujb.storage.supabase.co/storage/v1/upload/resumable',
          headers:{authorization:'Bearer '+session.access_token,apikey:SUPABASE_KEY},
          retryDelays:[0,3000,5000,10000,20000],
          uploadDataDuringCreation:true,
          removeFingerprintOnSuccess:true,
          storeFingerprintForResuming:false,
          chunkSize:6*1024*1024,
          metadata:{bucketName:BUCKET,objectName:path,contentType:contentType,cacheControl:'0'},
          onError:error=>{try{tusUpload.abort(true).catch(()=>{})}catch(_){};reject(error)},
          onProgress:(uploaded,total)=>{
            const percent=Math.min(100,Math.round(uploaded/total*100));
            if(button)button.textContent=t('Uploading… ','တင်နေသည်… ')+percent+'%';
          },
          onSuccess:resolve
        });
        tusUpload.start();
      });
      const selectedEvent = currentEvents().find(e=>e.date===date && e.title===name) || {};
      const {data,error:insertError} = await sb.from('festival_media').insert({
        festival_date:date,festival_name:name,
        festival_kind:isNormalDayUpload ? 'normal' : (selectedEvent.kind || 'festival'),
        festival_theme:isNormalDayUpload ? 'normal' : (selectedEvent.theme || 'national'),
        display_time:'00:00:00',timezone:TZ,
        blob_url:'storage://'+BUCKET+'/'+path,blob_path:path,
        content_type:contentType,file_size_bytes:uploadFile.size,created_by:currentUser.id
      }).select('id,festival_date,festival_name,blob_path,content_type,file_size_bytes').single();
      if (insertError) {
        await sb.storage.from(BUCKET).remove([path]);
        uploadedPath = '';
        throw insertError;
      }
      mediaRows.push(data);
      lastMediaFetch = Date.now();
      signedUrlCache.delete(path);
      alert(t('Video uploaded successfully. It will play automatically on its date.','Video တင်ပြီးပါပြီ။ သတ်မှတ်ရက်ရောက်လျှင် အလိုအလျောက် ပြသပါမည်။'));
      renderManager();
      syncDateTimeVideo(true);
      return true;
    } catch (error) {
      if (uploadedPath) {
        try { await sb.storage.from(BUCKET).remove([uploadedPath]); } catch (_) {}
      }
      alert(t('Upload failed: ','တင်မရပါ: ')+error.message);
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
      #pdkFestivalVideoManager label{font-size:13px;font-weight:750;color:#f4d58c}
      #pdkFestivalVideoManager input,#pdkFestivalVideoManager select{width:100%;min-height:44px;padding:9px;border-radius:9px}
      #pdkFestivalVideoManager button{min-height:44px;padding:9px 13px;border-radius:10px}
      #pdkFestivalVideoManager button:disabled{opacity:.45;cursor:not-allowed}
      .pdk-fvm-note{font-size:12px;opacity:.78;margin:0}
      .pdk-fvm-date-upload{display:grid;gap:9px;margin-top:14px;padding:13px;border:1px solid rgba(220,190,120,.32);border-radius:13px;background:rgba(8,24,42,.55)}
      .pdk-fvm-date-upload h3{margin:0;color:#f4d58c;font-size:15px}
.pdk-fvm-native-picker{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid rgba(255,210,120,.55);border-radius:10px;background:rgba(255,255,255,.06);font-weight:700}.pdk-fvm-native-picker input{display:block;max-width:100%;min-width:0;color:inherit;font:inherit}
            .pdk-fvm-date-list{display:grid;gap:8px}
      .pdk-fvm-date-item{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px;border:1px solid rgba(220,190,120,.2);border-radius:10px}
      .pdk-fvm-date-copy{min-width:0;flex:1 1 180px}.pdk-fvm-date-copy strong,.pdk-fvm-date-copy small{display:block}.pdk-fvm-date-copy small{font-size:11px;opacity:.72;margin-top:3px}
      .pdk-fvm-date-status{font-size:11px;opacity:.78}
      .pdk-fvm-date-item button{min-height:38px;padding:7px 11px;border-radius:9px}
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
    seed2027 = Array.isArray(window.__pdkThailandFestivalEvents) ? window.__pdkThailandFestivalEvents.map(e=>({...e})) : [];
    lastCalendarYear = today().year;
    // Staff and Event Staff pages do not include the Owner calendar script.
    // Seed their date lookup here so the same festival footage works on every role.
    setGlobalEvents(eventsForYear(lastCalendarYear));
    installFestivalDateUploadPopup();
    if (typeof window.renderThailandFestivalCalendar === 'function') {
      window.renderThailandFestivalCalendar = renderCalendar;
    }
    const holidayLabel=document.getElementById('appHolidayValue');
    if(holidayLabel){new MutationObserver(()=>{const selected=activeDateAndTitle();const row=mediaRows.find(x=>x.festival_date===selected.date&&(selected.title?x.festival_name===selected.title:true))||mediaRows.find(x=>x.festival_date===selected.date);if(row&&(holidayLabel.textContent!==row.festival_name||holidayLabel.hidden)){holidayLabel.textContent=row.festival_name;holidayLabel.hidden=false;holidayLabel.classList.add('is-special');holidayLabel.classList.remove('is-holiday');}}).observe(holidayLabel,{childList:true,characterData:true,subtree:true});}
    if (sb && sb.auth) {
      sb.auth.onAuthStateChange(() => {
        mediaRows=[];lastMediaFetch=0;
        setTimeout(()=>{if(document.getElementById('appDateTime'))syncDateTimeVideo(true);},500);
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
    setTimeout(()=>syncDateTimeVideo(true),1500);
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
