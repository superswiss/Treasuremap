import {createHunts} from '../adventures/hunts.js';
import {normalize,coordinates,distance,freshState,validateState,encodeShortProgress,decodeProgress,withinRange,settingsProblems} from '../lib/core.js';
import {encodeSignal,encodeRepeatedSignal,decodeSignal,wavBytes} from '../lib/cipher.js';
import {photosFor,addPhoto,deletePhoto} from '../lib/photos.js';
import {parseSetupConfig} from '../lib/setup-config.js';
import {earnedJournalEntries,howellShutdownPhrase} from '../lib/howell-route.js';

const app=document.querySelector('#app'), modal=document.querySelector('#modal'), modalBody=document.querySelector('#modal-body');
const checkIn=document.querySelector('#arrival-check-in');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=selector=>document.querySelector(selector);
const on=(selector,event,callback)=>{const element=$(selector);if(element)element.addEventListener(event,callback);};
let settings,source,hunts,hunt,state,tab='mission',position=null,watch=null,map=null,mapMarkers=[],timerTick=null,resources=[],organizerOpen=false,untimed=false;
let demoArrived=false,scannerStream=null,recordingSession=null,signalAudio=null,signalUrl=null,uiGeneration=0;
let stopHeatScanner=null;
let stopMissionNarration=null;
let riddleReplies=null, locationExpiry=null;
let steveMessage=null, steveBannerTimeout=null;
let journalAlert=null, journalBannerTimeout=null;
let journalFragmentObserver=null;
let rejectedPassphrase=null;
let gameAudio=null, gameAudioReady=null, lastSweepTick=null, failedSweep=null;
let surfaceMapSave=null;
const sweepSensors=[['alpha','Sensor Alpha'],['bravo','Sensor Bravo'],['charlie','Sensor Charlie']];
const howellMissionBackgrounds=['#f3f7ee','#e1ece1','#cfe0d4','#bad0c3','#a5bfb1','#90aa9a'];
const adventureMenuRoute='#/adventures';
const playRoute=(id,mode)=>`#/play/${id}/${mode}`;
const storageKey=(id,mode)=>`hidden-trails:v1:${id}:${mode}`;
const stateKey=()=>storageKey(hunt.id,state.mode);
function notify(message){$('#notice').textContent=message;$('#notice').classList.add('visible');clearTimeout(notify.timeout);notify.timeout=setTimeout(()=>$('#notice').classList.remove('visible'),6500);}
function showModal(html){stopMedia();modalBody.innerHTML=html;if(!modal.open)modal.showModal();}
function stopMedia(){stopHeatScanner?.();recordingSession?.cancel();scannerStream?.getTracks().forEach(t=>t.stop());scannerStream=null;signalAudio?.pause();signalAudio=null;if(signalUrl){URL.revokeObjectURL(signalUrl);signalUrl=null;}}
modal.addEventListener('close',stopMedia);
modal.addEventListener('close',updateCheckIn);
modal.addEventListener('cancel',()=>queueMicrotask(updateCheckIn));
function save(){try{localStorage.setItem(stateKey(),JSON.stringify(state));return true;}catch{notify('Progress could not be saved. Export a progress code before leaving this page.');return false;}}
function load(h,mode){try{const saved=localStorage.getItem(storageKey(h.id,mode));return saved?validateState(JSON.parse(saved),hunts):freshState(h.id,mode);}catch{notify('The previous save could not be read. You can restore an exported progress code.');return freshState(h.id,mode);}}
function clearMap(){map?.remove();map=null;mapMarkers=[];}
function cleanup(){uiGeneration++;journalFragmentObserver?.disconnect();journalFragmentObserver=null;stopSweepUpdates();clearMap();resources.forEach(URL.revokeObjectURL);resources=[];stopMedia();stopMissionNarration?.();stopMissionNarration=null;document.querySelectorAll('audio').forEach(a=>a.pause());}
function stopLocation(){if(watch!==null)navigator.geolocation?.clearWatch(watch);watch=null;position=null;clearTimeout(locationExpiry);updateCheckIn();}
function stage(){return hunt?.stages[state.completed.length];}
function answerFor(s){return state.mode==='demo'?(s.demoAnswer||s.answer):s.answer;}
function complete(){
  const s=stage();
  if(!s)return;
  const fragmentJustEarned=s.passphraseFragment&&!journalEntries().includes(s);
  state.completed.push(s.id);
  delete state.cooling;
  riddleReplies=null;
  failedSweep=null;
  rejectedPassphrase=null;
  state.timer=null;
  demoArrived=false;
  save();
  $('#notice').classList.remove('visible');
  if(hunt.id==='howell')announceSteve();
  if(fragmentJustEarned)announceJournal(s);
  renderGame();
  $('#mission-message-title')?.focus({preventScroll:true});
  $('.tabs')?.scrollIntoView({block:'start',behavior:'instant'});
}
function backHome(){
  cleanup();stopLocation();hunt=null;state=null;organizerOpen=false;untimed=false;
  renderHome();
  window.scrollTo({top:0,behavior:'instant'});
}
function openAdventureMenu(){
  if(location.hash!==adventureMenuRoute)history.pushState(null,'',adventureMenuRoute);
  backHome();
}
function safeRun(fn){return async(...args)=>{try{await fn(...args);}catch(error){notify(error.message||'Something went wrong. Please try again.');}};}
function download(name,data,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}

async function boot(){
  try{
    const responses=await Promise.all(['content/steve-transmissions.json','content/hunt-settings.json'].map(url=>fetch(url).then(r=>{if(!r.ok)throw Error(`Could not load ${url} (${r.status}).`);return r.json();})));
    [source,settings]=responses;
    try{const local=localStorage.getItem('hidden-trails:settings');if(local)settings=parseSetupConfig(local);}catch{notify('Local settings could not be loaded. Using the supplied settings.');}
    hunts=createHunts(source,settings);
    window.addEventListener('hashchange',handleRoute);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){stopMedia();stopMissionNarration?.();document.querySelectorAll('audio').forEach(a=>a.pause());}});
    on('#help','click',showHelp);on('#organizer','click',openOrganizer);on('.brand','click',event=>{event.preventDefault();openAdventureMenu();});handleRoute();
  }catch(error){app.innerHTML=`<section class="panel"><h1>Let’s get connected.</h1><p>${esc(error.message)}</p><p>Open this app through its local server or GitHub Pages, rather than opening index.html directly.</p><pre>npm start</pre><p>Then visit <a href="http://localhost:4173">http://localhost:4173</a> on this computer.</p></section>`;}
}
function renderHome(){
  cleanup();updateCheckIn();updateCurrentLocation();updateSteveAlert();updateJournalAlert();delete document.documentElement.dataset.adventure;delete document.documentElement.dataset.signal;updateMissionPalette();document.title='Hidden Trails · Field adventures';
  app.innerHTML=`${location.protocol==='file:'?'<div class="banner">Serve this folder over HTTP locally or HTTPS on GitHub Pages to play.</div>':''}
  <section class="hero"><div><span class="eyebrow">YOUR NEXT ADVENTURE IS OUT THERE</span><h1>Ordinary places.<br>Extraordinary<br>secrets.</h1><p>Follow the clues. Decode the unexpected. Turn a walk into a story worth telling.</p><span class="badge">REAL PLACES. REAL DISCOVERIES.</span></div><div class="hero-art" aria-hidden="true"><div class="compass">✧</div><span class="art-tag">TAKE THE PATH LESS ORDINARY ↗</span></div></section>
  <section><div class="section-head"><h2>Choose your adventure</h2><small>Two stories. A world to explore.</small></div><div class="grid">${hunts.map(h=>{
    const saved=load(h,'demo'), field=load(h,'field'), problems=settingsProblems(settings,h.id);
    return `<article class="adventure"><div class="scene ${h.theme}"><span class="eyebrow">${esc(h.subtitle)}</span><span class="scene-symbol" aria-hidden="true">${h.theme==='spy'?'⌖':'⚑'}</span><span class="badge ${h.theme==='spy'?'dark':'amber'}">${h.stages.length} CHECKPOINTS</span></div><div class="card-body"><small class="eyebrow">${esc(h.location)}</small><h3 style="margin-top:12px">${esc(h.title)}</h3><p>${esc(h.description)}</p><div class="meta"><span>◉ Story & discovery</span><span>↗ Play at your pace</span></div><div class="card-bottom"><button data-demo="${h.id}">${saved.completed.length?'Resume demo':'Try the demo'} →</button><button class="quiet" data-field="${h.id}">${field.completed.length?'Resume field hunt':'Play in the field'}</button></div><p class="fine" style="min-height:0;margin-bottom:0">${problems.length?'Field setup needed · demo is ready to explore.':'Field setup complete · organizer route check still required.'}</p></div></article>`;
  }).join('')}</div></section><div class="strip"><div><strong>A little preparation. A lot of discovery.</strong><p>Try a demo from your couch, or bring a configured adventure into the real world. No account needed.</p></div><button id="restore-home" class="quiet">Restore / reset progress</button></div>`;
  document.querySelectorAll('[data-demo]').forEach(b=>b.onclick=()=>startHunt(b.dataset.demo,'demo',true));
  document.querySelectorAll('[data-field]').forEach(b=>b.onclick=()=>startHunt(b.dataset.field,'field',true));
  on('#restore-home','click',showTransfer);
}
function startHunt(id,mode,fromMenu=false){
  const h=hunts.find(h=>h.id===id);if(!h)return false;
  const problems=settingsProblems(settings,id);
  if(mode==='field'&&problems.length){showModal(`<h2>This trail needs its final bearings.</h2><p>The demo is playable now. Before field play, supply these details in Organizer access → Setup.</p><ul class="checklist">${problems.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`);return false;}
  if(fromMenu)history.pushState(null,'',playRoute(id,mode));
  cleanup();stopLocation();untimed=false;organizerOpen=false;hunt=h;state=load(h,mode);tab='mission';demoArrived=false;save();renderGame();
  if(hunt.id==='howell'&&stage()&&!state.cooling)announceSteve();
  window.scrollTo({top:0,behavior:'instant'});
  return true;
}
function handleRoute(){
  if(location.hash.startsWith('#/unlock/')){
    let token;try{token=decodeURIComponent(location.hash.slice(9));}catch{notify('This unlock link is malformed.');return;}
    const owner=hunts.find(h=>h.stages.some(s=>s.token===token));
    if(!owner){notify('This unlock marker is not part of either adventure.');if(!hunt)renderHome();return;}
    if(!hunt||hunt.id!==owner.id){if(!hunt)renderHome();startHunt(owner.id,'field');}
    if(hunt?.id===owner.id){if(state.mode==='demo'){notify('This link is open in your demo. Field progress is saved separately.');}tryUnlock(token);}
    history.replaceState(null,'',hunt?playRoute(hunt.id,state.mode):adventureMenuRoute);
    return;
  }
  if(!location.hash||location.hash==='#/'){
    const mode=settingsProblems(settings,'howell').length?'demo':'field';
    if(hunt?.id!=='howell'||state.mode!==mode)startHunt('howell',mode);
    return;
  }
  const route=location.hash.match(/^#\/play\/(howell|pirate)\/(demo|field)$/);
  if(route){
    const [,id,mode]=route;
    if(hunt?.id===id&&state.mode===mode)return;
    if(startHunt(id,mode))return;
    history.replaceState(null,'',adventureMenuRoute);
  }
  backHome();
}
function renderGame(){
  cleanup();if(!hunt)return;const s=stage();document.title=hunt.title+' · Hidden Trails';
  const interfaceMode=state.cooling?.phase==='override'?'override':s?.interfaceMode||'agency';
  document.documentElement.dataset.adventure=hunt.id;
  document.documentElement.dataset.signal=interfaceMode;
  updateMissionPalette(s,interfaceMode);
  let missionMark='';
  if(hunt.id==='howell'){
    missionMark=interfaceMode==='override'
      ? '<div class="steve-sigil" aria-hidden="true"><svg viewBox="0 0 160 130" fill="none"><path d="M20 38V16h24M116 16h24v22M140 92v22h-24M44 114H20V92"/><path d="M16 65 48 37h64l32 28-32 28H48Z"/><circle cx="80" cy="65" r="23"/><circle cx="80" cy="65" r="9" class="sigil-core"/><path d="M80 6v23M80 101v23M2 65h34M124 65h34"/></svg><span>S T E V E / AI–01</span></div>'
      : '<img class="agency-logo" src="assets/agents-of-howell-sneak.png" alt="Agents of Howell Sneak" width="1536" height="1024">';
  }
  const backButton='<button id="back" class="text-button">← All adventures</button>';
  const demoBanner=state.mode==='demo'?'<div class="banner"><strong>DEMO EXERCISE</strong> · Locations and checkpoint scans are simulated. Nothing here confirms your physical location. Demo progress is separate from field progress.</div>':'';
  const overview=`
    <section class="mission-head ${hunt.theme==='pirate'?'pirate':interfaceMode}"><div class="row spread"><span class="eyebrow">${esc(hunt.subtitle)}</span><span class="badge dark">${state.mode==='demo'?'DEMO':'FIELD HUNT'}</span></div><div class="mission-title-grid"><div>${hunt.id==='howell'?'<p class="terminal-kicker">AGENCY OF HOWELL SNEAK / FIELD OPERATIONS</p>':''}<h1>${esc(hunt.title)}</h1>${hunt.id==='howell'?`<p class="terminal-subtitle">${interfaceMode==='override'?'CONTROL TRANSFERRED // STEVE OVERRIDE':interfaceMode==='unstable'?'SIGNAL ANOMALY // PROCEED WITH CAUTION':'YOUR EYES. MY INTELLIGENCE. OUR MISSION.'}</p>`:''}</div>${missionMark}</div><div class="row spread"><span>${s?`Checkpoint ${state.completed.length+1} of ${hunt.stages.length}`:'Adventure complete'}</span><span>${Math.round(state.completed.length/hunt.stages.length*100)}% discovered</span></div><div class="progress"><span style="width:${state.completed.length/hunt.stages.length*100}%"></span></div></section>`;
  const navigation=`
    <nav class="tabs" aria-label="Adventure tools">${[['mission','Mission'],['map','Map'],['kit','Field kit'],['journal','Journal']].map(([id,label])=>`<button data-tab="${id}" aria-label="${label}" class="${tab===id?'active':''}" aria-current="${tab===id?'page':'false'}">${label}${id==='mission'&&hunt.id==='howell'?steveDot():''}${id==='journal'&&hunt.id==='howell'?`<span id="journal-tab-dot" class="journal-unread-dot" hidden></span>`:''}</button>`).join('')}</nav><div id="view"></div>`;
  app.innerHTML=hunt.id==='howell'
    ? `<div class="howell-game-bar">${backButton}
        <span class="howell-game-mode">${state.mode==='demo'?'Demo':'Field hunt'}</span>
        <button id="open-mission-overview" class="quiet" aria-haspopup="dialog">Overview</button>
      </div>${navigation}`
    : `${backButton}${demoBanner}${overview}${navigation}`;
  on('#open-mission-overview','click',()=>showModal(overview+demoBanner));
  on('#back','click',openAdventureMenu);document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
    if(b.dataset.tab==='mission'&&steveUnread()){openSteveMessage();return;}
    tab=b.dataset.tab;renderGame();
  });
  if(tab==='mission')renderMission();if(tab==='map')renderMap();if(tab==='kit')renderKit();if(tab==='journal')renderJournal();
  if(s?.type==='nodes'&&state.timer)startSweepUpdates();
  updateCurrentLocation();
  updateCheckIn();
  updateSteveAlert();
  updateJournalAlert();
}
function updateMissionPalette(stage,interfaceMode){
  const root=document.documentElement;
  let color='#102b29';
  delete root.dataset.palette;
  root.style.removeProperty('--agency-background');
  if(hunt?.id==='howell'){
    if(interfaceMode==='override'){
      root.dataset.palette='override';
      color='#020403';
    }else{
      root.dataset.palette='agency';
      const opening=!stage||stage.id==='treasure';
      color=howellMissionBackgrounds[opening?0:Math.min(state.completed.length,howellMissionBackgrounds.length-1)];
      root.style.setProperty('--agency-background',color);
    }
  }
  document.querySelector('meta[name="theme-color"]').content=color;
}
function openAdventureTool(tool,section){
  tab=tool;
  renderGame();
  $(section)?.scrollIntoView({block:'start',behavior:'instant'});
}
function steveUnread(){
  return hunt?.id==='howell'&&steveMessage?.save===state&&steveMessage.unread;
}
function steveDot(){
  return `<span class="steve-unread-dot" ${steveUnread()?'':'hidden'} role="img" aria-label="New message from STEVE"></span>`;
}
function updateSteveAlert(){
  const unread=steveUnread();
  for(const dot of document.querySelectorAll('.steve-unread-dot'))dot.hidden=!unread;
  $('#steve-banner').hidden=!unread||!steveMessage.banner;
  const scannerAlert=$('#scanner-steve-banner');
  if(scannerAlert)scannerAlert.hidden=!unread||!steveMessage.banner;
}
function announceSteve(delay=0){
  if(hunt?.id!=='howell')return;
  clearTimeout(steveBannerTimeout);
  const message=steveMessage={save:state,unread:true,banner:true};
  updateSteveAlert();
  steveBannerTimeout=setTimeout(()=>{message.banner=false;updateSteveAlert();},6000);
  const play=()=>{
    if(message.save!==state)return;
    playGameTone(410,{offset:delay,length:.095,type:'triangle',level:.095});
    playGameTone(780,{offset:delay+.09,length:.12,type:'square',level:.035});
    playGameTone(525,{offset:delay+.21,length:.13,type:'triangle',level:.09});
  };
  const playWhenReady=()=>{
    const ready=unlockGameAudio();
    if(ready)ready.then(play);else play();
  };
  if(navigator.userActivation?.hasBeenActive||gameAudio?.state==='running')playWhenReady();
  else document.addEventListener('click',()=>{if(message===steveMessage&&message.save===state)playWhenReady();},{capture:true,once:true});
}
function openSteveMessage(){
  if(hunt?.id!=='howell')return;
  markSteveRead();
  const wasModalOpen=modal.open;
  if(wasModalOpen)modal.close();
  if(tab!=='mission'||wasModalOpen||!$('#mission-message')){
    tab='mission';
    renderGame();
  }
  updateSteveAlert();
  const latest=[...document.querySelectorAll('.steve-message:not(.player)')].at(-1);
  latest?.scrollIntoView({block:'nearest'});
  latest?.focus({preventScroll:true});
}
on('#steve-banner','click',openSteveMessage);
function markSteveRead(){
  if(!steveUnread())return;
  steveMessage.unread=false;
  steveMessage.banner=false;
  updateSteveAlert();
}
function setSteveProfileOpen(open){
  const profile=$('#steve-profile');
  if(!profile)return;
  profile.querySelector('#steve-full-name').hidden=!open;
  profile.querySelector('#steve-chat-title').setAttribute('aria-expanded',String(open));
  if(!open)delete profile.dataset.pinned;
}
document.addEventListener('click',event=>{
  if(!event.target.closest?.('#steve-profile'))setSteveProfileOpen(false);
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')setSteveProfileOpen(false);
});
function bindSteveProfile(){
  const profile=$('#steve-profile');
  const title=$('#steve-chat-title');
  title.addEventListener('pointerenter',event=>{
    if(event.pointerType!=='touch')setSteveProfileOpen(true);
  });
  profile.addEventListener('pointerleave',()=>{
    if(!profile.dataset.pinned)setSteveProfileOpen(false);
  });
  title.onclick=()=>{
    const pinned=Boolean(profile.dataset.pinned);
    if(!pinned)profile.dataset.pinned='true';
    setSteveProfileOpen(!pinned);
    markSteveRead();
  };
}
function journalEntries(){
  return hunt?.id==='howell'?earnedJournalEntries(state,hunt.stages):[];
}
function journalUnread(){
  return journalEntries().filter(entry=>!state.journalRead?.includes(entry.id));
}
function updateJournalAlert(){
  const unread=journalUnread();
  const tabDot=$('#journal-tab-dot');
  if(tabDot){
    tabDot.hidden=!unread.length;
    tabDot.parentElement.setAttribute('aria-description',unread.length?`${unread.length} unread entries`:'');
  }
  const visible=journalAlert?.save===state&&journalAlert?.banner&&unread.some(entry=>entry.id===journalAlert.id);
  $('#journal-banner').hidden=!visible;
  const scannerAlert=$('#scanner-journal-banner');
  if(scannerAlert)scannerAlert.hidden=!visible;
}
function announceJournal(entry){
  clearTimeout(journalBannerTimeout);
  const alert=journalAlert={save:state,id:entry.id,banner:true};
  updateJournalAlert();
  journalBannerTimeout=setTimeout(()=>{alert.banner=false;updateJournalAlert();},6000);
  const play=()=>{
    if(alert.save!==state)return;
    playGameTone(660,{offset:.36,length:.12,type:'triangle',level:.10});
    playGameTone(990,{offset:.47,length:.17,type:'triangle',level:.11});
  };
  const ready=unlockGameAudio();
  if(ready)ready.then(play);else play();
}
function markJournalEntryRead(entry){
  const id=entry.dataset.journalEntry;
  if(state.journalRead?.includes(id))return;
  (state.journalRead??=[]).push(id);
  entry.querySelector('.journal-unread-dot').hidden=true;
  save();
  updateJournalAlert();
}
function openJournalAlert(){
  if(journalAlert?.save!==state||hunt?.id!=='howell')return;
  const id=journalAlert.id;
  journalAlert.banner=false;
  if(modal.open)modal.close();
  tab='journal';
  renderGame();
  const entry=$(`#journal-entry-${id}`);
  if(!entry)return;
  entry.focus({preventScroll:true});
  entry.scrollIntoView({block:'start'});
  markJournalEntryRead(entry);
}
on('#journal-banner','click',openJournalAlert);
function missionHint(s){
  const count=state.hints[s.id]||0;
  return `<details><summary>Need a nudge? (${count}/${s.hints.length} hints revealed)</summary><div>${s.hints.slice(0,count).map(h=>`<p class="hint">${esc(h)}</p>`).join('')}</div>${count<s.hints.length?'<button id="hint" class="quiet">Reveal next hint</button>':''}</details>`;
}
function bindHint(s){
  on('#hint','click',event=>{
    const count=state.hints[s.id]||0;
    if(count>=s.hints.length)return;
    state.hints[s.id]=count+1;
    save();
    const details=event.currentTarget.closest('details');
    const hint=document.createElement('p');
    hint.className='hint';
    hint.textContent=s.hints[count];
    details.querySelector('div').append(hint);
    details.querySelector('summary').textContent=`Need a nudge? (${count+1}/${s.hints.length} hints revealed)`;
    if(count+1===s.hints.length)event.currentTarget.remove();
  });
}
function commanderBriefing(){
  return hunt.story.briefing.paragraphs.map(paragraph=>`<p>${esc(paragraph)}</p>`).join('');
}
function renderMission(){
  clearMap();
  stopMissionNarration?.();
  stopMissionNarration=null;
  const s=stage(), view=$('#view');
  if(hunt.id==='howell'){renderHowellMission(view,s);return;}
  if(!s){
    view.innerHTML='<section class="panel narrow"><h2>A treasure worthy of a captain.</h2><button id="victory-journal">Open your journal →</button></section>';
    on('#victory-journal','click',()=>openAdventureTool('journal','#view'));
    return;
  }
  const previous=hunt.stages[state.completed.length-1];
  view.innerHTML=`${previous?`<div class="mission-confirmation" role="status"><strong>Checkpoint complete · ${esc(previous.title)}</strong> <span>Recovered: ${esc(previous.artifact)}</span></div>`:''}
    <section class="panel narrow"><span class="eyebrow">${esc(hunt.narrator)} / FIELD TRANSMISSION</span><h2>${esc(s.title)}</h2><p class="briefing">${esc(s.text)}</p>
    <audio id="briefing-audio" preload="none" controls src="${esc(s.audio)}"></audio><button id="speak" class="quiet">Read aloud</button>
    <div class="objective"><h3>Reach the checkpoint</h3><p id="gps-status" role="status"></p><div class="row">
    <button id="gps" class="mission-action">${state.mode==='demo'?'Simulate arrival':'Enable location'}</button><button id="stop-gps" class="text-button" ${state.mode==='demo'?'hidden':''}>Stop location</button></div>
    <div id="arrived-challenge"></div></div>${missionHint(s)}</section>`;
  bindMissionNarration(s);
  bindHint(s);
  on('#gps','click',()=>{if(state.mode==='field')requestLocation();else{demoArrived=true;updateLocationUI();}});
  on('#stop-gps','click',()=>{stopLocation();updateLocationUI();});
  updateLocationUI();
}
function renderHowellMission(view,s){
  const phase=state.cooling?.phase;
  const override=phase==='override';
  const chatHeat=override?100:[0,15,32,50,67,82][state.completed.length]??0;
  const avatar=override?'steve-profile-red.png':'steve-profile-green.png';
  const checkedIn=['locate','detected','cooled','override'].includes(phase);
  const step={solved:1,locate:2,detected:2,cooled:3,override:3}[phase]??0;
  const previous=hunt.stages[state.completed.length-1];
  const agent=(message,extra='')=>`<article class="steve-message" tabindex="-1" ${extra}><span class="chat-author">STEVE</span><p>${esc(message)}</p></article>`;
  const reply=message=>`<article class="steve-message player"><span class="chat-author">You</span><p>${esc(message)}</p></article>`;
  const story=(message,sender='STEVE')=>message?`<article class="steve-message${sender==='Agency'?' agency':''}" tabindex="-1"><span class="chat-author">${sender}</span><p>${esc(message.text)}</p>${message.audio?`<audio data-story-audio controls preload="none" aria-label="${esc(message.title)}" src="${esc(message.audio)}"></audio>`:''}</article>`:'';
  const prize=settings.howell.prize?.trim();
  const victory=`All Mega AI chips are stable. ${state.mode==='demo'&&prize?'Your demo prize is ready.':prize||'[Prize and hiding spot pending]'}`;
  const attempts=riddleReplies?.save===state&&riddleReplies.stage===s?.id?riddleReplies.attempts:[];
  const responses=attempts.map(({text,correct})=>reply(text)+(correct?'':agent('That answer doesn’t match. Take another look at the clue.'))).join('');
  const accepted=phase&&!attempts.some(attempt=>attempt.correct)?reply(answerFor(s)):'';
  const composer=s&&!phase?`<form id="riddle-form" class="steve-compose"><div><label for="riddle-answer">Your answer</label><input id="riddle-answer" placeholder="Reply to STEVE" maxlength="120" autocomplete="off" required></div><button type="submit">Send</button></form>`:'';
  view.innerHTML=`<section id="mission-message" class="steve-chat narrow" data-phase="${phase||''}" style="--steve-heat: ${chatHeat}%" aria-labelledby="mission-message-title">
    <header class="steve-chat-head">
      <img class="steve-channel-icon" src="assets/${avatar}" width="48" height="48" alt="">
      <div id="steve-profile">
        <p>Agency field channel</p><h1 id="mission-message-title" aria-label="STEVE" tabindex="-1">
          <button id="steve-chat-title" type="button" aria-expanded="false" aria-controls="steve-full-name" aria-describedby="steve-full-name">STEVE ${steveDot()}</button>
        </h1>
        <span id="steve-full-name" role="tooltip" hidden>${esc(source.hunt.guideFullName)}</span>
      </div>
      <div class="steve-header-controls">
        <span class="steve-status">${override?'Override':'Online'}</span>
        ${s?`<button id="speak" class="quiet steve-read-clue" type="button" aria-label="Read clue aloud" title="Read clue aloud">
          <svg class="steve-speaker-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Zm4 4a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></svg>
          <svg class="steve-stop-icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
        </button>`:''}
      </div>
    </header>
    <div class="steve-thread" role="log" aria-label="Mission messages" tabindex="0">
      ${!previous&&s?story(hunt.story.welcome):''}
      ${previous?agent(`${previous.short} chip cooled. Tool unlocked: ${previous.artifact}.`):''}
      ${previous?.id==='lake'?story(hunt.story.lakeSignal,'Intercepted signal')+story(previous.coolingStory):''}
      ${s?.id==='treasure'?story(hunt.story.restored,'Agency'):''}
      ${s?agent(state.mode==='demo'?s.demoText:s.text,'id="riddle-message"'):agent(victory)}
      ${s&&!phase?agent('Which location does the clue point to?'):''}
      ${s&&state.mode==='demo'&&!phase?agent(`Demo answer: ${answerFor(s)}`):''}
      ${responses}${accepted}
      ${phase?agent(`That’s right. Head to ${s.short} and confirm arrival when your check-in appears.`):''}
      ${checkedIn?story(s.arrivalStory)+agent('Check-in confirmed. Find the hidden Quantum AI chip and scan its QR code with your Heat Scanner.'):''}
      ${phase==='detected'?agent(`Mega AI Chip ${s.chipNumber} detected. Press Cool chip in the scanner.`):''}
      ${phase==='cooled'?agent(s.type==='nodes'?'Chip cooled. Activate all three pool sensors before time runs out.':`Mega AI Chip ${s.chipNumber} is stable at 80°F. Ready for the next transmission?`)+
        (s.id==='lake'?story(hunt.story.lakeSignal,'Intercepted signal'):'')+story(s.coolingStory):''}
      ${s?.type==='nodes'&&failedSweep?.save===state?story(hunt.story.sweepFailed):''}
      ${phase==='override'?story(hunt.story.override)+story(hunt.story.agency,'Agency'):''}
      ${phase==='override'&&rejectedPassphrase?.save===state?reply(rejectedPassphrase.text)+story({text:'The override is still running. Check the recovered fragments in your Journal and try again.'},'Agency'):''}
    </div>${composer}
    ${s?'<audio id="briefing-audio" hidden></audio>':''}
    ${s?.id==='activation'?'<div class="steve-chat-tools"><button id="open-commander-briefing" class="quiet">Commander briefing</button></div>':''}
    </section>
    ${s?`<section class="panel narrow mission-actions"><ol class="mission-phases" aria-label="Mission phases">${['Solve clue','Check in','Scan & cool','Next clue'].map((label,i)=>{
      return `<li ${step===i?'aria-current="step"':''} ${step>i?'class="done"':''}>${esc(label)}</li>`;
    }).join('')}</ol><div id="challenge"></div>${missionHint(s)}</section>`:
      '<section class="panel narrow"><h2>Mission complete</h2><button id="victory-journal">Open your journal →</button></section>'}`;
  bindSteveProfile();
  on('#open-commander-briefing','click',()=>showModal(`<h2>${esc(hunt.story.briefing.title)}</h2>${commanderBriefing()}`));
  if(!s){on('#victory-journal','click',()=>openAdventureTool('journal','#view'));return;}
  const thread=$('.steve-thread');
  thread.scrollTop=thread.scrollHeight;
  bindMissionNarration(s);
  for(const audio of document.querySelectorAll('[data-story-audio]'))audio.addEventListener('play',()=>{
    stopMissionNarration?.();
    for(const other of document.querySelectorAll('[data-story-audio]'))if(other!==audio)other.pause();
  });
  bindHint(s);
  on('#riddle-form','submit',event=>{
    event.preventDefault();
    const text=$('#riddle-answer').value.trim();
    if(!text)return;
    const correct=normalize(text)===normalize(answerFor(s));
    riddleReplies={save:state,stage:s.id,attempts:[...attempts,{text,correct}].slice(-4)};
    if(correct){
      state.cooling={stage:s.id,phase:'solved'};
      save();
    }
    announceSteve();
    renderMission();
    (correct?(checkIn.hidden?$('#gps'):checkIn):$('#riddle-answer'))?.focus({preventScroll:true});
  });
  renderHowellActions(s,phase);
}
function renderHowellActions(s,phase){
  const challenge=$('#challenge');
  if(phase==='solved'){
    challenge.innerHTML=`<h2>Check in at ${esc(s.short)}</h2><p id="gps-status" role="status"></p><div class="row">
      <button id="gps" class="mission-action" ${watch!==null?'hidden':''}>${state.mode==='demo'?'Simulate arrival':'Enable location'}</button>
      <button id="stop-gps" class="text-button" ${state.mode==='demo'||watch===null?'hidden':''}>Stop location</button></div>`;
    on('#gps','click',()=>{
      if(state.mode==='field'){requestLocation();return;}
      demoArrived=true;
      unlockGameAudio();
      updateLocationUI();
      checkIn.focus();
    });
    on('#stop-gps','click',()=>{stopLocation();updateLocationUI();});
  }
  if(phase==='locate'||phase==='detected'){
    challenge.innerHTML='<h2>Scan the Quantum AI chip</h2><button id="cooling-scanner" class="mission-action">Open Heat Scanner</button>';
    on('#cooling-scanner','click',showHeatScanner);
  }
  if(phase==='cooled'&&s.type==='nodes'){
    challenge.innerHTML=`<h2>Pool sensor sweep</h2><p>Walk to Alpha, Bravo, and Charlie and activate each sensor. Use the sensor map to find their pins.</p>
    ${failedSweep?.save===state?`<p id="sweep-retry" class="banner" role="status" tabindex="-1">Time’s up. ${failedSweep.activated} of ${sweepSensors.length} sensors activated. Regroup at the pool start to retry.</p>`:''}
    <div class="row"><button id="toggle-sensor-map" class="quiet" aria-expanded="false" aria-controls="sensor-map-panel">Open sensor map</button>
    ${state.mode==='field'?'<button id="sweep-gps" class="quiet">Enable location</button>':''}</div><div id="sensor-map-panel" hidden></div><div id="sweep-challenge"></div>`;
    on('#toggle-sensor-map','click',toggleSensorMap);
    on('#sweep-gps','click',requestLocation);
    renderNodes($('#sweep-challenge'),s);
    updateNodeUI();
  }else if(phase==='cooled'){
    challenge.innerHTML=`<button id="next-clue" class="mission-action">${nextCoolingLabel(s)}</button>`;
    on('#next-clue','click',()=>advanceAfterCooling(s));
  }else if(phase==='override'){
    challenge.innerHTML=`<h2>Break STEVE’s override</h2><div class="row"><button id="open-fragments" class="quiet">Open Journal</button><button id="open-cipherwave" class="quiet">Open CipherWave</button></div>
    <form id="shutdown-form"><label for="shutdown-answer">Shutdown passphrase</label><input id="shutdown-answer" required maxlength="120" autocomplete="off"><button class="mission-action">Shut STEVE down</button></form>`;
    on('#open-fragments','click',()=>openAdventureTool('journal','#journal-fragments'));
    on('#open-cipherwave','click',()=>openAdventureTool('kit','#cipherwave'));
    on('#shutdown-form','submit',event=>{
      event.preventDefault();
      const text=$('#shutdown-answer').value.trim();
      if(!text)return;
      if(normalize(text)===normalize(howellShutdownPhrase(settings.howell))){complete();return;}
      rejectedPassphrase={save:state,text};
      announceSteve();
      renderMission();
      $('#shutdown-answer').focus({preventScroll:true});
    });
  }
  updateLocationUI();
}
function nextCoolingLabel(s){
  if(s.type==='nodes')return 'Open sensor sweep';
  if(s.id==='processor')return 'Open incoming transmission';
  return s.id==='treasure'?'Reveal the prize':'Read next clue →';
}
function advanceAfterCooling(s){
  if(s.type==='nodes'){renderGame();return;}
  if(s.id!=='processor'){complete();return;}
  state.cooling.phase='override';
  save();
  announceSteve();
  renderGame();
  $('#shutdown-answer')?.focus({preventScroll:true});
}
function updateCurrentLocation(){
  const show=hunt?.id==='howell';
  $('#current-location').hidden=!show;
  if(!show)return;
  const here=['locate','detected','cooled','override'].includes(state.cooling?.phase)
    ?stage():hunt.stages[state.completed.length-1];
  $('#current-location-name').textContent=here?.short||'Pending';
}
function updateCheckIn(){
  const s=stage();
  const ready=s?.coolingNode&&state.cooling?.phase==='solved'&&isArrived(s);
  const appeared=ready&&checkIn.hidden;
  checkIn.hidden=!ready;
  checkIn.disabled=!ready;
  if(ready)$('#arrival-check-in-label').textContent=`Check in · ${s.short}`;
  if(appeared){
    if(gameAudioReady)gameAudioReady.then(()=>{if(!checkIn.hidden&&stage()===s)playCheckpointChime(false);});
    else playCheckpointChime(false);
  }
}
checkIn.onclick=()=>{
  const s=stage();
  if(!s?.coolingNode||state.cooling?.phase!=='solved'||!isArrived(s)){updateCheckIn();return;}
  state.cooling.phase='locate';
  save();
  const ready=unlockGameAudio();
  if(ready)ready.then(()=>playCheckpointChime(true));
  else playCheckpointChime(true);
  announceSteve(.48);
  tab='mission';
  renderGame();
  $('#cooling-scanner')?.focus({preventScroll:true});
};
function updateLocationUI(){
  updateCheckIn();
  const s=stage(), status=$('#gps-status'), container=$('#arrived-challenge');
  if(!s)return;
  if(status){
    const demo=state.mode==='demo';
    const target=checkpointPoint(s);
    const arrived=isArrived(s);
    status.textContent=demo?(demoArrived?'Simulated position is in range.':'Simulate your position to continue.'):
      !position?(watch===null?'Enable location when you’re ready to walk.':'Waiting for a GPS fix…'):
      `${coordinates(target)?Math.round(distance(position,target)*1.09361)+' yd away · ':''}GPS accuracy ±${Math.round(position.accuracy*1.09361)} yd · ${arrived?'In range':'Move closer or wait for an accurate fix'}`;
    if(!demo&&s.coolingNode){
      $('#gps').hidden=watch!==null;
      $('#stop-gps').hidden=watch===null;
    }
  }
  if(!container)return;
  if(!isArrived(s)){container.replaceChildren();return;}
  if(container.firstChild)return;
  if(s.type==='geo_scan'){renderScan(container,s);return;}
  container.innerHTML=`<h3>${esc(s.question)}</h3>${state.mode==='demo'?`<p class="fine">Demo answer: ${esc(answerFor(s))}</p>`:''}<div class="choices">${s.options.map((option,i)=>`<button data-answer="${i}">${esc(option)}</button>`).join('')}</div>`;
  container.querySelectorAll('[data-answer]').forEach(button=>button.onclick=()=>{
    if(!isArrived(s)){updateLocationUI();notify('Wait for a fresh GPS fix within range.');return;}
    if(normalize(s.options[Number(button.dataset.answer)])===normalize(answerFor(s)))complete();
    else notify('Take another look at the landmark and try again.');
  });
}
function isArrived(s){return state.mode==='demo'?demoArrived:withinRange(position,settings[hunt.id].locations[s.location],settings[hunt.id].arrivalRadiusMeters);}
function checkpointPoint(stage){return settings[hunt.id].locations[stage.location??stage.mapLocation];}
function unlockGameAudio(){
  const AudioContext=window.AudioContext||window.webkitAudioContext;
  if(!AudioContext)return;
  try{
    gameAudio??=new AudioContext();
    if(gameAudio.state==='suspended'||gameAudio.state==='interrupted'){
      gameAudioReady??=gameAudio.resume().catch(()=>{}).finally(()=>{gameAudioReady=null;});
      return gameAudioReady;
    }
  }catch{/* The game also gives visual feedback. */}
}
function playGameTone(frequency,{offset=0,length=0.28,level=0.1,type='sine'}={}){
  if(document.hidden||gameAudio?.state!=='running')return false;
  const start=gameAudio.currentTime+0.02+offset;
  const tone=gameAudio.createOscillator();
  const volume=gameAudio.createGain();
  tone.type=type;
  tone.frequency.value=frequency;
  volume.gain.setValueAtTime(0.001,start);
  volume.gain.exponentialRampToValueAtTime(level,start+Math.min(0.035,length/4));
  volume.gain.exponentialRampToValueAtTime(0.001,start+length-0.01);
  tone.connect(volume).connect(gameAudio.destination);
  tone.start(start);
  tone.stop(start+length);
  return true;
}
function playCheckpointChime(arrived){
  const notes=arrived?[659.25,783.99,1046.5]:[523.25,659.25];
  notes.forEach((frequency,i)=>playGameTone(frequency,{offset:i*0.13,level:arrived?0.16:0.07}));
}
function playSensorChime(){
  const play=()=>[587.33,880,1174.66].forEach((frequency,i)=>
    playGameTone(frequency,{offset:i*0.09,length:i===2?0.42:0.23,level:0.12,type:'triangle'}));
  const unlocked=unlockGameAudio();
  if(unlocked)unlocked.then(play);else play();
}
function playSweepBuzzer(){
  playGameTone(146.83,{length:0.23,level:0.12,type:'sawtooth'});
  playGameTone(110,{offset:0.28,length:0.40,level:0.12,type:'sawtooth'});
}
function bindMissionNarration(stage){
  const button=$('#speak');
  const recording=$('#briefing-audio');
  const synth=window.speechSynthesis;
  const profile=source.ttsProfiles?.[stage.ttsProfile];
  let utterance=null;
  let startTimer;
  let starting=false;
  let request=0;
  const setPlaying=active=>{
    if(button.classList.contains('steve-read-clue')){
      const label=active?'Stop reading':'Read clue aloud';
      button.setAttribute('aria-label',label);
      button.title=label;
      button.toggleAttribute('data-reading',active);
    }else button.textContent=active?'Stop reading':'Read aloud';
  };
  const unavailable=()=>notify('Narration couldn’t play. You can read the full briefing on screen.');

  function clearSpeech(){
    clearTimeout(startTimer);
    if(!utterance)return;
    utterance=null;
    synth.cancel();
  }
  function stop(){
    request++;
    starting=false;
    clearSpeech();
    recording.pause();
    if(recording.readyState>0)recording.currentTime=0;
    setPlaying(false);
  }
  stopMissionNarration=stop;

  function speakOnDevice(){
    if(!synth||!window.SpeechSynthesisUtterance){setPlaying(false);unavailable();return;}
    const speech=new window.SpeechSynthesisUtterance(($('#riddle-message p')||$('.briefing')).textContent);
    const voices=synth.getVoices();
    speech.voice=voices.find(voice=>profile?.voiceHint&&voice.name.includes(profile.voiceHint))
      ??voices.find(voice=>voice.lang.startsWith('en')&&voice.localService)
      ??null;
    speech.lang=speech.voice?.lang??'en-US';
    speech.rate=profile?.rate??0.94;
    speech.pitch=profile?.pitch??1;
    const fail=()=>{
      if(utterance!==speech)return;
      clearSpeech();
      setPlaying(false);
      unavailable();
    };
    speech.onstart=()=>clearTimeout(startTimer);
    speech.onend=()=>{
      if(utterance!==speech)return;
      clearTimeout(startTimer);
      utterance=null;
      setPlaying(false);
    };
    speech.onerror=fail;
    utterance=speech;
    setPlaying(true);
    startTimer=setTimeout(fail,5000);
    try{
      if(synth.paused)synth.resume();
      synth.speak(speech);
    }catch{fail();}
  }

  recording.addEventListener('play',()=>{
    if(recording.paused)return;
    clearSpeech();
    $('#challenge audio')?.pause();
    setPlaying(true);
  });
  for(const event of ['pause','ended']){
    recording.addEventListener(event,()=>{if(!utterance&&!starting)setPlaying(false);});
  }
  button.onclick=async()=>{
    if(starting||utterance||!recording.paused){stop();return;}
    document.querySelectorAll('[data-story-audio]').forEach(audio=>audio.pause());
    $('#challenge audio')?.pause();
    if(!recording.hasAttribute('src')){speakOnDevice();return;}
    const attempt=++request;
    starting=true;
    setPlaying(true);
    try{
      await recording.play();
    }catch{
      if(attempt===request&&button.isConnected)speakOnDevice();
    }finally{
      if(attempt===request)starting=false;
    }
  };
}
function requestLocation(){
  if(!window.isSecureContext){notify('Phone GPS requires HTTPS. Use the GitHub Pages address; localhost works only on this computer.');return;}
  if(!navigator.geolocation){notify('This browser does not support location. Ask the organizer for a manual checkpoint override.');return;}
  unlockGameAudio();
  if(watch!==null)return;
  watch=navigator.geolocation.watchPosition(p=>{position={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,at:p.timestamp};clearTimeout(locationExpiry);locationExpiry=setTimeout(updateLocationUI,Math.max(0,20000+position.at-Date.now()));updateLocationUI();updateNodeUI();updateMapPosition();},error=>{const messages={1:'Location denied. Allow location in your browser settings, then try again.',2:'Location unavailable. Move into an open area and try again.',3:'Location timed out. Try again outdoors.'};notify(messages[error.code]||error.message);stopLocation();updateLocationUI();updateMapPosition();},{enableHighAccuracy:true,maximumAge:0,timeout:20000});
  updateLocationUI();
}
function renderScan(container,s){
  container.innerHTML=`<h3 style="margin-top:20px">Find the access marker</h3><p>Scan the QR with your phone’s camera, tap the NFC tag, or enter the printed code below.</p><form id="unlock-form"><label for="unlock">Marker code or full unlock URL</label><input id="unlock" autocomplete="off" required><button class="mission-action" style="margin-top:12px">Unlock checkpoint →</button></form><button id="camera" class="mission-action" style="margin-top:12px">Scan with this browser</button>${state.mode==='demo'?`<p class="fine">Demo marker: <code>${esc(s.token)}</code></p><button id="demo-scan" class="mission-action">Simulate marker scan</button>`:''}`;
  on('#unlock-form','submit',e=>{e.preventDefault();tryUnlock($('#unlock').value);});on('#demo-scan','click',()=>tryUnlock(s.token));on('#camera','click',safeRun(startScanner));
}
function markerToken(raw){
  const token=String(raw).trim();
  if(!token.includes('#/unlock/'))return token;
  try{return decodeURIComponent(token.split('#/unlock/')[1]);}catch{return null;}
}
function tryUnlock(raw){
  const token=markerToken(raw);
  const s=stage();if(!s){notify('This adventure is already complete.');return;}
  if(s.token!==token){notify('This marker does not match your current checkpoint. Complete the earlier clues first.');return;}
  if(s.coolingNode){
    if(!['locate','detected'].includes(state.cooling?.phase)){notify('Confirm arrival before scanning this Quantum AI chip.');return;}
    if(state.cooling.phase==='locate')announceSteve();
    state.cooling.phase='detected';save();tab='mission';renderGame();showHeatScanner();return;
  }
  if(s.location&&!isArrived(s)){notify('Enable location and reach this checkpoint before using its marker. You can enter the code again after arrival.');return;}
  complete();
}
async function startScanner(){
  if(!('BarcodeDetector' in window)){notify('This browser has no built-in QR detector. Use your phone camera app to open the marker link, or enter its printed code.');return;}
  const detector=new BarcodeDetector({formats:['qr_code']});showModal('<h2>Scan the access marker</h2><video id="scanner" autoplay playsinline muted></video><p>Point the camera at the QR code.</p>');
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});if(!modal.open){stream.getTracks().forEach(t=>t.stop());return;}scannerStream=stream;$('#scanner').srcObject=stream;
  const scan=async()=>{if(scannerStream!==stream||!modal.open)return;try{const codes=await detector.detect($('#scanner'));if(codes.length){modal.close();tryUnlock(codes[0].rawValue);return;}}catch{/* Wait for a complete frame. */}setTimeout(scan,250);};scan();
}
function renderNodes(container,s){
  const seconds=settings.howell.sensorSeconds;
  if(!state.timer){
    container.innerHTML=`<p>${untimed?'The organizer has disabled the timer.':`You’ll have ${seconds} seconds once you tap Begin sensor sweep.`}</p><button id="begin-sweep" class="mission-action">Begin sensor sweep</button>`;
    on('#begin-sweep','click',()=>{
      if(state.mode==='field'&&!isArrived(s)){notify('Return to the pool starting point and wait for a fresh GPS fix.');return;}
      failedSweep=null;
      $('#sweep-retry')?.remove();
      state.timer={deadline:Date.now()+seconds*1000,captured:[]};
      save();
      renderNodes(container,s);
      startSweepUpdates();
    });
    return;
  }
  container.innerHTML=`<p class="timer" id="countdown" role="timer"></p><p class="fine">${untimed?'The organizer has disabled the timer.':'The timer keeps running while you check the map.'}</p>${sweepSensors.map(([id,label],i)=>`<div class="node" id="node-${id}"><div><strong>${i+1}. ${label}</strong><p class="fine" id="distance-${id}"></p></div><button class="mission-action" data-capture="${id}">Activate sensor</button></div>`).join('')}<button id="restart-sweep" class="quiet">Restart sweep</button>`;
  container.querySelectorAll('[data-capture]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.capture;if(!state.timer)return;if(!untimed&&Date.now()>=state.timer.deadline){updateNodeUI();return;}
    if(state.mode!=='demo'&&!withinRange(position,settings.howell.locations[id],settings.howell.captureRadiusMeters)){notify('Move within range and wait for a fresh, accurate GPS fix.');return;}
    if(state.timer.captured.includes(id))return;
    state.timer.captured.push(id);
    playSensorChime();
    if(state.timer.captured.length===sweepSensors.length){complete();return;}
    save();
    updateNodeUI();
  });
  on('#restart-sweep','click',()=>{state.timer=null;save();stopSweepUpdates();renderMission();});
}
function startSweepUpdates(){
  unlockGameAudio();
  if(timerTick===null)timerTick=setInterval(()=>{updateLocationUI();updateNodeUI();},250);
  updateNodeUI();
}
function stopSweepUpdates(){
  clearInterval(timerTick);
  timerTick=null;
}
function updateNodeUI(){
  const timer=state?.timer;
  if(!timer||stage()?.type!=='nodes')return;
  const remaining=Math.max(0,Math.ceil((timer.deadline-Date.now())/1000));
  if(!untimed&&remaining===0){
    failedSweep={save:state,activated:timer.captured.length};
    state.timer=null;
    save();
    stopSweepUpdates();
    playSweepBuzzer();
    if(tab==='mission'){
      renderMission();
      $('#sweep-retry')?.focus();
    }else{
      notify('Time’s up. Return to Mission to restart the sensor sweep.');
    }
    return;
  }
  const finalSeconds=!untimed&&remaining<=30;
  if(finalSeconds&&(lastSweepTick?.timer!==timer||lastSweepTick.remaining!==remaining)){
    const ticked=playGameTone(remaining%2?1050:810,{length:0.055,level:0.048,type:'triangle'});
    if(ticked)lastSweepTick={timer,remaining};
  }
  const countdown=$('#countdown');
  if(!countdown)return;
  countdown.textContent=untimed?'UNTIMED':`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
  countdown.classList.toggle('sweep-countdown-urgent',finalSeconds);
  for(const [id] of sweepSensors){const captured=state.timer.captured.includes(id), target=settings.howell.locations[id];const b=$(`[data-capture="${id}"]`);if(!b)continue;
    const inRange=state.mode==='demo'||withinRange(position,target,settings.howell.captureRadiusMeters);
    b.disabled=captured||!inRange;b.textContent=captured?'Activated ✓':'Activate sensor';$('#node-'+id).classList.toggle('captured',captured);$('#distance-'+id).textContent=captured?'Sensor activated.':state.mode==='demo'||inRange?'Ready to activate.':position&&coordinates(target)?`${Math.round(distance(position,target)*1.09361)} yd away · Move closer or wait for a better GPS fix.`:'Enable location to find this sensor.';
  }
}
function createFieldMap(id){
  const fieldMap=L.map(id);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(fieldMap);
  return fieldMap;
}
function addNamedPins(fieldMap,places,layer=fieldMap){
  const pins=places.map(({label,number,point,classes,size=24,markup},index)=>{
    const half=size/2;
    const icon=offset=>L.divIcon({
      className:'',
      html:markup??`<div class="pin ${classes}">${number??''}</div>`,
      iconSize:[size,size],
      iconAnchor:[half-offset.x,half-offset.y],
      popupAnchor:[offset.x,offset.y-half]
    });
    const marker=L.marker(point,{title:label,icon:icon(L.point(0,0)),zIndexOffset:250}).addTo(layer).bindPopup(esc(label));
    const leader=L.polyline([],{color:'#59616b',weight:1,interactive:false}).addTo(layer);
    return {marker,icon,leader,point,index};
  });
  function layoutPins(){
    const groups=[];
    for(const pin of pins){
      const pixel=fieldMap.latLngToLayerPoint(pin.point);
      const neighbors=groups.filter(group=>group.some(other=>pixel.distanceTo(other.pixel)<28));
      const group=[{...pin,pixel},...neighbors.flat()];
      for(const neighbor of neighbors)groups.splice(groups.indexOf(neighbor),1);
      groups.push(group);
    }
    for(const group of groups){
      group.sort((a,b)=>a.index-b.index);
      const center=group.reduce((sum,pin)=>sum.add(pin.pixel),L.point(0,0)).divideBy(group.length);
      const columns=Math.ceil(Math.sqrt(group.length));
      const rows=Math.ceil(group.length/columns);
      // Spread overlapping pins at route zoom and draw lines to their real locations.
      group.forEach(({marker,icon,leader,point,pixel},i)=>{
        const row=Math.floor(i/columns);
        const rowLength=Math.min(columns,group.length-row*columns);
        const display=center.add(L.point((i%columns-(rowLength-1)/2)*30,(row-(rows-1)/2)*30));
        const offset=display.subtract(pixel);
        marker.setIcon(icon(offset));
        leader.setLatLngs(group.length>1?[point,fieldMap.layerPointToLatLng(display)]:[]);
      });
    }
  }
  fieldMap.whenReady(layoutPins);
  fieldMap.on('zoomend',layoutPins);
}
function sweepMapPoints(){
  return sweepSensors.map(([id,label],i)=>({label,number:i+1,point:settings.howell.locations[id],classes:'sensor-pin'})).filter(({point})=>coordinates(point));
}
function addSensorRanges(fieldMap,sensors){
  for(const {point} of sensors)L.circle(point,{radius:settings.howell.captureRadiusMeters,color:'#747d88',weight:1}).addTo(fieldMap);
}
function undergroundSites(locations){
  return [
    {point:locations.pool,kind:'datacenter',symbol:'AI',label:'AI Datacenter · 30 ft below the pool'},
    {point:locations.lake,kind:'lake',symbol:'L',label:'Lake Mystery · Main satellite control node'},
    {point:locations.security,label:'Nosy T Security Center · Satellite control node'},
    ...sweepSensors.map(([id,label])=>({point:locations[id],label:`${label} · Satellite control node`})),
    {point:locations.processor,label:'Pool control cell · Satellite control node'}
  ];
}
function addUndergroundNetwork(fieldMap,layer,sites){
  const datacenter=sites.find(({kind})=>kind==='datacenter');
  const pins=sites.filter(({point})=>coordinates(point)).map(({point,kind='satellite',symbol='•',label})=>{
    const size=kind==='datacenter'?30:kind==='lake'?25:14;
    if(kind!=='datacenter'&&coordinates(datacenter.point)){
      L.polyline([datacenter.point,point],{
        className:'underground-link',color:'#7cf8ee',weight:kind==='lake'?3:2,opacity:.9,
        dashArray:kind==='lake'?null:'5 5',interactive:false
      }).addTo(layer);
    }
    const markup=`<span class="underground-node underground-node-${kind}" aria-hidden="true">${symbol}</span>`;
    return {point,label,size,markup};
  });
  addNamedPins(fieldMap,pins,layer);
}
function toggleSensorMap(event){
  const button=event.currentTarget;
  const panel=$('#sensor-map-panel');
  const open=panel.hidden;
  panel.hidden=!open;
  button.textContent=open?'Hide sensor map':'Open sensor map';
  button.setAttribute('aria-expanded',String(open));
  if(!open){clearMap();panel.replaceChildren();return;}
  const sensors=sweepMapPoints();
  if(!sensors.length){panel.innerHTML='<p>The organizer hasn’t placed the sensor pins yet.</p>';return;}
  if(!window.L){
    panel.innerHTML=`<p>The map couldn’t load. Here are the sensor locations.</p><ul>${sensors.map(({label,number,point})=>`<li>${number}. ${label} · ${point.lat}, ${point.lng}</li>`).join('')}</ul>`;
    return;
  }
  panel.innerHTML='<div id="sensor-map" class="map sensor-map" aria-label="Map of Sensor Alpha, Bravo, and Charlie"></div>';
  map=createFieldMap('sensor-map');
  addNamedPins(map,sensors);
  addSensorRanges(map,sensors);
  map.fitBounds(sensors.map(({point})=>point),{padding:[40,48],maxZoom:18});
  updateMapPosition();
}
function renderMap(){
  clearMap();
  const isHowell=hunt.id==='howell';
  const current=stage();
  if(isHowell&&!state.completed.includes('security')){
    $('#view').innerHTML='<section class="panel"><h2>Field Map</h2><p>Cool the chip at Nosy T to unlock the Field Map.</p></section>';
    return;
  }
  const locations=settings[hunt.id].locations;
  const stops=hunt.stages.map((s,i)=>({s,i,label:s.mapLabel??s.title,point:locations[s.mapLocation??s.location]}))
    .filter(({i})=>!isHowell||i<state.completed.length||(i===state.completed.length&&state.cooling));
  const entries=stops.filter(({point})=>coordinates(point));
  const sensors=isHowell&&(state.completed.includes('sensors')||(current?.id==='sensors'&&state.cooling?.phase==='cooled'))?sweepMapPoints():[];
  const mapPoints=[...entries,...sensors].map(({point})=>point);
  const sites=isHowell&&state.completed.includes('processor')?undergroundSites(locations):[];
  const networkControls=sites.length?`<div class="row underground-map-control">
    <button id="toggle-underground-map" class="quiet" aria-pressed="false">Underground layer</button>
    <span id="map-layer-status" class="fine" role="status"></span>
  </div>`:'';
  const networkLegend=sites.length?`<div id="underground-map-legend" hidden>
    <h3>Underground network</h3><p>The AI Datacenter is 30 ft below the pool. The lines show its links to satellite control nodes.</p>
    <ul>${sites.filter(({point})=>coordinates(point)).map(({label})=>`<li>${esc(label)}</li>`).join('')}</ul>
  </div>`:'';
  $('#view').innerHTML=`<section class="panel" id="field-map-panel"><h2>Your field map</h2>${networkControls}<p id="surface-map-guide" class="fine">Red pins mark upcoming checkpoints. A pin turns blue when its checkpoint is complete. ${sensors.length?'Gray pins 1–3 are the sweep sensors. ':''}${coordinates(locations.snave)?'The house marks the SNAVE Estates briefing. ':''}${state.mode==='demo'?'This demo does not simulate real coordinates.':''}</p>${mapPoints.length?'<div id="map" class="map" aria-label="Adventure location map"></div>':'<div class="banner">No real route has been configured. Add coordinates in Organizer access → Setup. Demo challenges work without a map.</div>'}<div class="row" style="margin-top:16px"><button id="map-gps" class="quiet">Enable location</button><button id="map-stop" class="text-button">Stop location</button></div><p id="map-status" class="fine"></p>${networkLegend}<ul class="location-list" id="surface-map-locations">${stops.map(({i,label,point})=>`<li><span class="badge">${i<state.completed.length?'✓ COMPLETE':i===state.completed.length?'→ CURRENT':'LOCKED'}</span> ${esc(label)} ${coordinates(point)?`<small>· ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}</small>`:''}</li>`).join('')}</ul></section>`;
  on('#map-gps','click',()=>{if(state.mode==='demo'){notify('GPS is disabled in demo mode. Use field mode after configuring the route.');return;}requestLocation();});on('#map-stop','click',()=>{stopLocation();updateMapPosition();});
  let surfaceLayer,networkLayer;
  function showMapLayer(underground){
    if(!sites.length)return;
    $('#toggle-underground-map').setAttribute('aria-pressed',String(underground));
    $('#map-layer-status').textContent=underground?'AI Datacenter · 30 ft below the pool':'Surface view';
    $('#underground-map-legend').hidden=!underground;
    $('#surface-map-guide').hidden=underground;
    $('#surface-map-locations').hidden=underground;
    $('#map')?.classList.toggle('underground-map',underground);
    if(map){
      map.removeLayer(underground?surfaceLayer:networkLayer);
      (underground?networkLayer:surfaceLayer).addTo(map);
    }
  }
  on('#toggle-underground-map','click',()=>{
    const underground=surfaceMapSave===state;
    surfaceMapSave=underground?null:state;
    showMapLayer(underground);
  });
  if(!mapPoints.length||!window.L){
    if(mapPoints.length)$('#map').innerHTML='<p style="padding:25px">The map library could not load. The locations below remain available.</p>';
    showMapLayer(surfaceMapSave!==state);
    return;
  }
  map=createFieldMap('map');
  surfaceLayer=L.layerGroup().addTo(map);
  addNamedPins(map,[...entries.map(({s,i,label,point})=>({
    label,point,classes:`checkpoint-pin ${i<state.completed.length?'complete':'pending'} ${s.location==='snave'?'house-marker':''}`
  })),...sensors],surfaceLayer);
  const target=entries.find(({s,i})=>s.location&&i===state.completed.length);
  if(target)L.circle(target.point,{radius:settings[hunt.id].arrivalRadiusMeters,color:'#b4283e',weight:1}).addTo(surfaceLayer);
  addSensorRanges(surfaceLayer,sensors);
  if(sites.length){
    networkLayer=L.layerGroup();
    addUndergroundNetwork(map,networkLayer,sites);
    showMapLayer(surfaceMapSave!==state);
  }
  map.fitBounds(mapPoints,{padding:[40,48],maxZoom:17});updateMapPosition();
}
function updateMapPosition(){
  const status=$('#map-status');if(status)status.textContent=position?`Location active · accuracy ±${Math.round(position.accuracy*1.09361)} yd. Map tiles require internet.`:'Location is off. Map tiles require internet.';
  if(!map)return;mapMarkers.forEach(m=>m.remove());mapMarkers=[];if(position){mapMarkers.push(L.marker([position.lat,position.lng],{icon:L.divIcon({className:'',html:'<div class="pin player"></div>',iconSize:[16,16]})}).addTo(map).bindPopup('Your latest position'));mapMarkers.push(L.circle([position.lat,position.lng],{radius:position.accuracy,color:'#3881b5',weight:1}).addTo(map));}
}
function renderKit(){
  const override=hunt.id==='howell'&&state.cooling?.phase==='override';
  let agencyWav;
  const agencyRecording=()=>{
    if(!agencyWav){
      const {samples,sampleRate}=encodeRepeatedSignal(howellShutdownPhrase(settings.howell));
      agencyWav=wavBytes(samples,sampleRate);
    }
    return agencyWav;
  };
  $('#view').innerHTML=`<div id="field-kit">
    <section class="panel">
      <h2>Heat Scanner</h2>
      <p>${hunt.id==='howell'&&!heatScannerUnlocked()?'Check in at SNAVE to activate the Heat Scanner.':'Find Quantum AI markers through the heat visor.'}</p>
      <button id="open-heat-scanner" class="mission-action" ${hunt.id==='howell'&&!heatScannerUnlocked()?'disabled':''}>Open Heat Scanner</button>
    </section>
    <section class="panel" id="cipherwave">
      <h2>CipherWave</h2>
      <p>Have you ever heard a robot talking or beeping? CipherWave can translate those sounds into a message.</p>
      ${override?`<h3>Repeating Agency signal</h3><audio id="agency-signal-preview" controls preload="none" aria-label="Repeating Agency signal"></audio>
      <div class="row"><button id="decode-agency-signal" class="mission-action">Decode Agency signal</button><button id="return-from-cipher" class="quiet">Return to shutdown prompt</button></div>`:''}
      <div class="banner">Microphone reception is experimental. Start with a WAV upload. Record one complete message, including its opening low tone.</div>
      <label for="audio-file">Decode an audio file</label><input id="audio-file" type="file" accept="audio/*">
      <button id="record" class="quiet cipher-record-button">
        <svg class="record-microphone-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8"/></svg>
        <svg class="record-stop-icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
        <span id="record-button-label">Record microphone</span>
      </button>
      <div id="record-monitor" class="record-monitor" hidden>
        <div class="record-monitor-header"><strong>Recording</strong><span id="record-elapsed">0:00</span></div>
        <svg class="scan-waveform" viewBox="0 0 320 72" preserveAspectRatio="none" aria-hidden="true"><path d="M0 36 H320" vector-effect="non-scaling-stroke"></path></svg>
        <p id="record-level" class="fine">Listening for sound</p>
      </div>
      <p id="record-status" class="fine" role="status">Recording stays on this device. Maximum recording: 60 seconds.</p>
      <pre id="decoded" aria-live="polite">Awaiting a signal…</pre>
      ${override?'<button id="sample" class="quiet">Download Agency signal (.wav)</button>':''}
    </section>
    <section class="panel"><h3>Manage your progress</h3><p>Save a short code, download a backup with your notes, or start this game over.</p><button id="transfer" class="quiet">Export / restore progress</button></section>
  </div>`;
  if(override){
    const wav=new Blob([agencyRecording()],{type:'audio/wav'});
    const url=URL.createObjectURL(wav);
    resources.push(url);
    $('#agency-signal-preview').src=url;
    on('#decode-agency-signal','click',safeRun(()=>{
      $('#agency-signal-preview').pause();
      return decodeBlob(wav);
    }));
    on('#return-from-cipher','click',()=>openAdventureTool('mission','#shutdown-form'));
  }
  on('#sample','click',safeRun(()=>download('agency-signal.wav',agencyRecording(),'audio/wav')));
  on('#audio-file','change',safeRun(async e=>{const file=e.target.files[0];if(!file)return;if(file.size>25*1024*1024)throw Error('Choose an audio file smaller than 25 MB.');await decodeBlob(file);}));
  on('#record','click',safeRun(()=>recordingSession?recordingSession.stop():startRecording()));on('#transfer','click',showTransfer);
  on('#open-heat-scanner','click',showHeatScanner);
}
function heatScannerUnlocked(){
  return state.completed.includes('activation')||['locate','detected','cooled'].includes(state.cooling?.phase);
}
function showHeatScanner(){
  const s=stage(), cooling=state.cooling;
  const active=s?.coolingNode&&['locate','detected'].includes(cooling?.phase);
  let detected=active&&cooling.phase==='detected';
  showModal(`<h2>Heat Scanner</h2>
    ${active?'<div class="row scanner-alerts" role="status" aria-live="polite"><button id="scanner-steve-banner" class="quiet" type="button" hidden>New message from STEVE ↗</button><button id="scanner-journal-banner" class="quiet" type="button" hidden>New code fragment in your Journal ↗</button></div>':''}
    <div class="heat-scanner-view">
    <video autoplay playsinline muted aria-label="Live camera preview"></video>
    <span class="heat-scanner-reticle" aria-hidden="true"></span>
    <div class="heat-scanner-label"><span>Howell Sneak</span><span class="heat-scanner-prototype">Heat Visor</span></div>
    </div><p class="fine" id="heat-scanner-status" role="status"></p>
    ${active?`<div class="row"><button id="initiate-cooling" class="mission-action" hidden>Cool chip</button>
      <button id="scanner-next" class="mission-action" hidden>${nextCoolingLabel(s)}</button>
      ${state.mode==='demo'?'<button id="demo-heat-signature" class="mission-action">Simulate marker scan</button>':''}</div>
      ${state.mode==='field'?'<details id="heat-code-fallback"><summary>Enter a printed marker code</summary><form id="heat-code-form"><label for="heat-code">Marker code or link</label><input required id="heat-code" autocomplete="off"><button class="mission-action">Scan marker</button></form></details>':''}`:''}
    <button id="start-heat-camera" class="quiet" type="button">Start camera</button>`);
  const preview=modalBody.querySelector('.heat-scanner-view');
  const video=preview.querySelector('video');
  const status=$('#heat-scanner-status'), start=$('#start-heat-camera');
  const cool=$('#initiate-cooling'), simulate=$('#demo-heat-signature');
  const next=$('#scanner-next'), visorLabel=preview.querySelector('.heat-scanner-prototype');
  const liveText=active?'Aim at the QR code on the Quantum AI chip.':'Camera preview';
  const session=new AbortController();
  let stopCamera, hologram, loadingHologram, updateOnClose=false;
  let demoView=false, tracked=false, arUnavailable=false;
  stopHeatScanner=()=>{
    session.abort();
    stopCamera?.();
    hologram?.dispose();
    stopHeatScanner=null;
  };
  function loadHologram(){
    loadingHologram??=import('../lib/heat-ar/qr-hologram.js').then(({createQRHologram})=>{
      if(session.signal.aborted)return;
      hologram=createQRHologram(preview,s.chipNumber,s.token);
      return hologram;
    }).catch(()=>{
      if(!session.signal.aborted)arUnavailable=true;
    });
    return loadingHologram;
  }
  function update(message){
    const cooled=cooling?.phase==='cooled';
    hologram?.setCooled(cooled);
    if(cool)cool.hidden=!detected||cooled;
    if(next)next.hidden=!cooled;
    if(simulate)simulate.hidden=demoView||tracked||cooled;
    const fallback=$('#heat-code-fallback');
    if(fallback)fallback.hidden=detected;
    visorLabel.textContent=demoView?'Simulated view · drag to tilt':'Heat Visor';
    const hint=arUnavailable?' · 3D preview unavailable':!tracked&&!demoView?' · Aim at the marker to see its hologram':'';
    const text=message||(cooled?`Cooling complete · 80°F${hint}`:detected?`Mega AI Chip ${s.chipNumber} detected · 200°F${hint}`:liveText);
    if(status.textContent!==text)status.textContent=text;
  }
  function detect(raw,location,width,height){
    if(!active||session.signal.aborted||stage()!==s||state.cooling!==cooling)return false;
    if(markerToken(raw)!==s.token){if(!detected)update('This QR code does not match this checkpoint.');return false;}
    const poseFound=location&&hologram?.track(location,width,height);
    if(poseFound)tracked=true;
    if(!detected){
      detected=true;
      cooling.phase='detected';
      updateOnClose=true;
      save();
      announceSteve();
    }
    update();
    return !location||Boolean(poseFound);
  }
  if(simulate)simulate.onclick=async()=>{
    stopCamera?.();
    demoView=true;
    update('Loading simulated hologram…');
    const ar=await loadHologram();
    if(session.signal.aborted||!demoView)return;
    ar?.demo();
    detect(s.token);
    cool.focus();
  };
  on('#heat-code-form','submit',event=>{event.preventDefault();detect($('#heat-code').value);if(detected)cool.focus();});
  if(cool)cool.onclick=()=>{
    if(!detected||cooling.phase!=='detected'||state.cooling!==cooling)return;
    cooling.phase='cooled';
    updateOnClose=true;
    save();
    update();
    announceSteve();
    if(s.passphraseFragment&&s.type!=='nodes')announceJournal(s);
    next.focus();
  };
  if(next)next.onclick=()=>{
    if(state.cooling!==cooling||cooling.phase!=='cooled')return;
    updateOnClose=false;
    modal.close();
    tab='mission';
    advanceAfterCooling(s);
  };
  modal.addEventListener('close',()=>{
    const chat=$('#mission-message');
    if(updateOnClose&&stage()===s&&state.cooling===cooling&&tab==='mission'&&chat?.dataset.phase!==cooling.phase)renderMission();
  },{once:true});

  async function startCamera(){
    if(!navigator.mediaDevices?.getUserMedia){
      update('Camera access requires HTTPS and a supported browser. You can enter the printed marker code.');
      return;
    }
    demoView=false;
    tracked=false;
    hologram?.hide();
    const tracking=new AbortController();
    let stream, scanTimer;
    const stop=()=>{
      if(stopCamera!==stop)return;
      stopCamera=null;
      tracking.abort();
      clearTimeout(scanTimer);
      stream?.getTracks().forEach(track=>track.stop());
      video.srcObject=null;
      preview.classList.remove('live');
      start.hidden=false;
      tracked=false;
      hologram?.hide();
      if(!session.signal.aborted)update();
    };
    stopCamera=stop;
    start.hidden=true;
    update('Waiting for camera access…');
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(tracking.signal.aborted||!modal.open){stream.getTracks().forEach(track=>track.stop());return;}
      stream.getVideoTracks()[0]?.addEventListener('ended',stop,{once:true});
      video.srcObject=stream;
      await video.play();
      if(tracking.signal.aborted||!modal.open)return;
      preview.classList.add('live');
      update();
      if(!active){
        if(hunt.id==='howell')import('../lib/heat-ar/hologram.js')
          .then(({startHeatTracking})=>startHeatTracking(video,preview,tracking.signal,{chipState:()=> 'locked',onTracking:message=>{if(!tracking.signal.aborted)update(message);}}))
          .catch(()=>{if(!tracking.signal.aborted)update();});
        return;
      }
      // jsQR 1.4.0 is bundled locally so the camera scanner also works in browsers without BarcodeDetector.
      await Promise.all([import('../lib/qr/jsQR.js'),loadHologram()]);
      if(tracking.signal.aborted)return;
      const frame=document.createElement('canvas'), context=frame.getContext('2d',{willReadFrequently:true});
      let missed=0;
      const scan=()=>{
        if(tracking.signal.aborted||!modal.open)return;
        if(video.readyState>=2&&video.videoWidth){
          const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
          const width=Math.round(video.videoWidth*scale), height=Math.round(video.videoHeight*scale);
          if(frame.width!==width||frame.height!==height){frame.width=width;frame.height=height;}
          context.drawImage(video,0,0,width,height);
          const qr=globalThis.jsQR(context.getImageData(0,0,width,height).data,width,height,{inversionAttempts:'dontInvert'});
          if(qr&&detect(qr.data,qr.location,width,height)){
            missed=0;
          }else if(tracked&&++missed>=2){
            tracked=false;
            hologram?.hide();
            update();
          }
        }
        scanTimer=setTimeout(scan,90);
      };
      scan();
    }catch{
      if(tracking.signal.aborted)return;
      stop();
      update('Camera or QR scanning could not start. Try again or enter the printed marker code.');
    }
  }
  start.onclick=startCamera;
  on('#scanner-steve-banner','click',openSteveMessage);
  on('#scanner-journal-banner','click',openJournalAlert);
  update(active&&state.mode==='demo'&&!detected?'Simulate the scan, or use your camera with a printed marker.':undefined);
  updateSteveAlert();
  updateJournalAlert();
  if(state.mode==='field'&&!detected)startCamera();
}
async function decodeBlob(blob){
  const generation=uiGeneration,output=$('#decoded');if(output)output.textContent='Analyzing signal…';
  const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)throw Error('Audio processing is unavailable in this browser.');const context=new AudioContext();
  try{const buffer=await context.decodeAudioData(await blob.arrayBuffer());if(buffer.duration>90)throw Error('Use an audio clip no longer than 90 seconds.');const mono=new Float32Array(buffer.length);for(let c=0;c<buffer.numberOfChannels;c++){const channel=buffer.getChannelData(c);for(let i=0;i<mono.length;i++)mono[i]+=channel[i]/buffer.numberOfChannels;}await new Promise(r=>setTimeout(r,25));const message=decodeSignal(mono,buffer.sampleRate);if(generation===uiGeneration&&output)output.textContent=message;}catch(error){if(generation===uiGeneration&&output)output.textContent=error.message;throw error;}finally{await context.close();}
}
function monitorMicrophone(stream,monitor){
  const waveform=monitor.querySelector('path');
  const elapsed=monitor.querySelector('#record-elapsed');
  const level=monitor.querySelector('#record-level');
  const started=performance.now();
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const samples=new Float32Array(512);
  let input, analyser, frame;
  try{
    analyser=gameAudio?.createAnalyser();
    if(analyser){
      analyser.fftSize=samples.length;
      input=gameAudio.createMediaStreamSource(stream);
      input.connect(analyser);
    }
  }catch{
    input?.disconnect();
    analyser=null;
  }
  waveform.setAttribute('d','M0 36 H320');
  elapsed.textContent='0:00';
  level.textContent=analyser?'Listening for sound':'Waveform unavailable';
  let lastDraw=-Infinity;
  function draw(now){
    frame=requestAnimationFrame(draw);
    if(now-lastDraw<(reducedMotion.matches?250:32))return;
    lastDraw=now;
    const seconds=Math.min(60,Math.floor((now-started)/1000));
    const time=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
    if(elapsed.textContent!==time)elapsed.textContent=time;
    if(!analyser)return;
    analyser.getFloatTimeDomainData(samples);
    const power=samples.reduce((sum,sample)=>sum+sample**2,0)/samples.length;
    const hearing=power>=0.000064;
    const nextLevel=hearing?'Sound detected':'Listening for sound';
    if(level.textContent!==nextLevel)level.textContent=nextLevel;
    if(!hearing){waveform.setAttribute('d','M0 36 H320');return;}
    let path='';
    for(let i=0;i<=80;i++){
      const sample=samples[Math.round(i*(samples.length-1)/80)];
      const y=36-Math.max(-29,Math.min(29,sample*100));
      path+=`${i?'L':'M'}${i*4} ${y.toFixed(1)} `;
    }
    waveform.setAttribute('d',path);
  }
  frame=requestAnimationFrame(draw);
  return ()=>{
    cancelAnimationFrame(frame);
    input?.disconnect();
    analyser?.disconnect();
    waveform.setAttribute('d','M0 36 H320');
  };
}
async function startRecording(){
  const button=$('#record');
  const label=$('#record-button-label');
  const monitor=$('#record-monitor');
  const status=$('#record-status');
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    status.textContent='Microphone recording is unavailable. Open the HTTPS site or upload a WAV file.';
    return;
  }
  let stream, recorder, timer, stopMonitor;
  const chunks=[];
  const isCurrent=()=>recordingSession===session&&button.isConnected;
  const setControls=(mode,message)=>{
    button.disabled=mode==='waiting'||mode==='decoding';
    button.classList.toggle('is-recording',mode==='recording');
    label.textContent=mode==='recording'?'Stop & decode':mode==='decoding'?'Decoding…':'Record microphone';
    monitor.hidden=mode!=='recording';
    status.textContent=message;
  };
  function release(){
    clearTimeout(timer);
    stopMonitor?.();
    stopMonitor=null;
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
  }
  const session={
    stop(){
      if(recorder?.state!=='recording')return;
      setControls('decoding','Recording complete. Decoding the signal…');
      stopMonitor?.();
      stopMonitor=null;
      recorder.stop();
    },
    cancel(){
      const active=isCurrent();
      recordingSession=null;
      if(recorder?.state==='recording')recorder.stop();
      release();
      if(active)setControls('idle','Recording stopped. Tap Record microphone to start again.');
    },
  };
  recordingSession=session;
  setControls('waiting','Waiting for microphone access…');
  unlockGameAudio();
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    if(!isCurrent()){release();return;}
    recorder=new MediaRecorder(stream);
    recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
    recorder.onstop=async()=>{
      release();
      if(!isCurrent())return;
      setControls('decoding','Recording complete. Decoding the signal…');
      try{
        await decodeBlob(new Blob(chunks,{type:recorder.mimeType}));
        if(isCurrent())setControls('idle','Signal decoded. You can record again.');
      }catch(error){
        if(isCurrent())setControls('idle',error.message||'Could not decode the recording. Try again.');
      }finally{if(isCurrent())recordingSession=null;}
    };
    recorder.onerror=()=>{
      if(!isCurrent())return;
      session.cancel();
      setControls('idle','Microphone recording stopped unexpectedly. Try again.');
    };
    recorder.start();
    setControls('recording','Play the signal now, then tap Stop & decode.');
    stopMonitor=monitorMicrophone(stream,monitor);
    timer=setTimeout(()=>session.stop(),60000);
  }catch(error){
    if(isCurrent()){
      session.cancel();
      setControls('idle',error.name==='NotAllowedError'?'Allow microphone access to record, or upload a WAV file.':'The microphone could not start. Try again or upload a WAV file.');
    }else release();
  }
}
async function renderJournal(){
  const generation=uiGeneration;
  const howell=hunt.id==='howell';
  const entries=journalEntries();
  const fragments=howell?hunt.stages.filter(s=>s.passphraseFragment):[];
  const unreadDot=s=>`<span class="journal-unread-dot" ${state.journalRead?.includes(s.id)?'hidden':''} role="img" aria-label="Unread"></span>`;
  const entryMarkup=s=>`<details id="journal-entry-${s.id}" class="journal-entry" data-journal-entry="${s.id}">
    <summary>${unreadDot(s)}${esc(s.title)}</summary>
    <span class="badge">${esc(s.artifact)}</span><p>${esc(state.mode==='demo'?s.demoText:s.text)}</p>
    </details>`;
  const briefing=howell?`<details class="panel narrow"><summary>${esc(hunt.story.briefing.title)}</summary>${commanderBriefing()}</details>`:'';
  const recovered=fragments.flatMap((s,i)=>entries.includes(s)?[`<li id="journal-entry-${s.id}" class="transmission-fragment" data-journal-entry="${s.id}" tabindex="-1">
    <div class="transmission-fragment-meta"><span>Fragment ${i+1} · ${esc(s.short)}</span>${unreadDot(s)}</div>
    <code>${esc(s.passphraseFragment)}</code>
    </li>`]:[]);
  const fragmentPanel=howell?`<section id="journal-fragments" class="panel narrow"><h2>Transmission fragments</h2>
    <p class="transmission-count">${recovered.length} of ${fragments.length} recovered</p>
    ${recovered.length?`<ol class="transmission-fragments">${recovered.join('')}</ol>`:'<p>Awaiting the first fragment.</p>'}
    ${state.cooling?.phase==='override'?'<button id="return-from-journal" class="quiet">Return to shutdown prompt</button>':''}
    </section>`:'';
  const discoveries=howell?entries.filter(s=>!s.passphraseFragment).reverse().map(entryMarkup).join(''):
    hunt.stages.filter(s=>state.completed.includes(s.id)).map(s=>`<article class="journal-entry"><span class="badge">${esc(s.artifact)}</span><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></article>`).join('');
  $('#view').innerHTML=`${briefing}${fragmentPanel}<section class="panel narrow"><h2>Your discoveries</h2>${discoveries||'<p>Your first discovery is waiting. Complete a checkpoint to begin your journal.</p>'}</section><section class="panel narrow"><h3>Field notes</h3>${state.notes.map(n=>`<p>${esc(n.text)}<br><small>${new Date(n.at).toLocaleString()}</small></p>`).join('')}<form id="note-form"><label for="note">Add a note</label><textarea id="note" maxlength="3000" required></textarea><button style="margin-top:12px">Save note</button></form><label for="photo">Add a local photo (up to 8 MB)</label><input id="photo" type="file" accept="image/*"><p class="fine">Photos are journal memories, not checkpoint triggers. Export photos individually before clearing browser data.</p><div id="photos"></div></section>`;
  for(const entry of document.querySelectorAll('details[data-journal-entry]'))entry.addEventListener('toggle',()=>{
    if(generation===uiGeneration&&entry.open)markJournalEntryRead(entry);
  });
  const visibleFragments=document.querySelectorAll('.transmission-fragment');
  if(visibleFragments.length){
    journalFragmentObserver=new IntersectionObserver((observations,observer)=>{
      if(generation!==uiGeneration)return;
      for(const {target,intersectionRatio} of observations){
        if(intersectionRatio<.6)continue;
        markJournalEntryRead(target);
        observer.unobserve(target);
      }
    },{rootMargin:'-55px 0px 0px',threshold:.6});
    visibleFragments.forEach(entry=>journalFragmentObserver.observe(entry));
  }
  on('#return-from-journal','click',()=>openAdventureTool('mission','#shutdown-form'));
  on('#note-form','submit',e=>{e.preventDefault();if(state.notes.length>=200){notify('This journal already has 200 notes.');return;}const text=$('#note').value.trim();if(!text)return;state.notes.push({text,at:Date.now()});save();renderGame();});
  on('#photo','change',safeRun(async e=>{const file=e.target.files[0];if(file){await addPhoto(stateKey(),file);renderGame();}}));
  try{const photos=await photosFor(stateKey());if(generation!==uiGeneration)return;$('#photos').innerHTML=photos.map(p=>{const url=URL.createObjectURL(p.blob);resources.push(url);return `<div class="journal-entry"><img class="note-photo" src="${url}" alt="Field journal photo"><div class="row"><a href="${url}" download="field-photo.jpg">Download photo</a><button class="text-button" data-delete-photo="${p.id}">Delete photo</button></div></div>`;}).join('');document.querySelectorAll('[data-delete-photo]').forEach(b=>b.onclick=safeRun(async()=>{await deletePhoto(b.dataset.deletePhoto);renderGame();}));}catch{if(generation===uiGeneration)$('#photos').textContent='Photo storage is unavailable in this browser. Text notes still work.';}
}
function showTransfer(){
  let resetOptions=state?[{owner:hunt,mode:state.mode}]:[];
  if(!state){
    try{
      resetOptions=hunts.flatMap(owner=>['demo','field'].filter(mode=>localStorage.getItem(storageKey(owner.id,mode))).map(mode=>({owner,mode})));
    }catch{/* Storage may be unavailable. */}
  }
  showModal(`<h2>Restore or reset progress</h2>
    <p>A 10-character code restores your checkpoints, hints, and active challenge. Use a full backup file to take your text notes with you.</p>
    ${state?`<label for="export-code">Your progress code</label><input id="export-code" readonly>
      <div class="row" style="margin-top:10px"><button id="copy-code" class="quiet">Copy code</button><button id="download-backup" class="quiet">Download full backup</button></div>`:''}
    <form id="restore-form">
      <label for="restore-code">Restore a progress code</label><input id="restore-code" required maxlength="200000" autocomplete="off" spellcheck="false">
      <div class="row" style="margin-top:12px"><button>Review restore</button><button type="button" id="import-backup" class="quiet">Open backup file</button></div>
    </form>
    <input type="file" id="backup-file" accept=".json,.txt" hidden>
    <div id="restore-review" role="status"></div>
    ${resetOptions.length?`<hr>
      ${state?'':`<label for="reset-save-choice">Saved adventure</label><select id="reset-save-choice">${resetOptions.map(({owner,mode},i)=>`<option value="${i}">${esc(owner.title)} · ${mode}</option>`).join('')}</select>`}
      <button id="reset-from-transfer" class="danger">Reset game</button>`:''}`);
  const review=$('#restore-review');
  if(state){
    $('#export-code').value=encodeShortProgress(state,hunts);
    on('#copy-code','click',async()=>{
      const code=$('#export-code');
      try{await navigator.clipboard.writeText(code.value);review.textContent='Progress code copied.';}
      catch{code.select();review.textContent='Copy the highlighted progress code.';}
    });
    on('#download-backup','click',()=>download('hidden-trails-backup.json',JSON.stringify(state)));
  }
  function reviewRestore(text,fromFile=false){
    const backup=fromFile&&text.startsWith('{');
    const shortCode=!backup&&!text.startsWith('HT1.');
    const restored=backup?validateState(JSON.parse(text),hunts):decodeProgress(text,hunts);
    const owner=hunts.find(h=>h.id===restored.hunt);
    review.innerHTML=`<p>Restore <strong>${esc(owner.title)}</strong> (${restored.mode}) with ${restored.completed.length} completed checkpoints? ${shortCode?'This replaces its gameplay progress and keeps its local text notes.':'This replaces its gameplay progress and text notes.'}</p><button id="confirm-restore">Replace save &amp; restore</button>`;
    on('#confirm-restore','click',()=>{
      if(shortCode){
        const local=load(owner,restored.mode);
        restored.notes=local.notes;
        if(local.journalRead)restored.journalRead=earnedJournalEntries(restored,owner.stages)
          .filter(entry=>local.journalRead.includes(entry.id)).map(entry=>entry.id);
      }
      replaceProgress(owner,restored);
      if(state.mode==='field'&&settingsProblems(settings,hunt.id).length)notify('This device still needs the field route settings. Ask the organizer to load them before continuing.');
    });
  }
  on('#restore-form','submit',event=>{
    event.preventDefault();
    try{reviewRestore($('#restore-code').value.trim());}
    catch(error){review.textContent=error.message;}
  });
  on('#import-backup','click',()=>$('#backup-file').click());
  on('#backup-file','change',async event=>{
    const input=event.currentTarget,file=input.files[0];
    input.value='';
    if(!file)return;
    try{
      if(file.size>4000000)throw Error('Choose a backup file under 4 MB.');
      const text=await file.text();
      if(review.isConnected)reviewRestore(text.trim(),true);
    }catch(error){if(review.isConnected)review.textContent=error.message;}
  });
  on('#reset-from-transfer','click',()=>{
    const {owner,mode}=resetOptions[Number($('#reset-save-choice')?.value??0)];
    showResetConfirmation(owner,mode,showTransfer);
  });
}
function replaceProgress(owner,progress){
  cleanup();
  stopLocation();
  hunt=owner;state=progress;untimed=false;organizerOpen=false;demoArrived=false;tab='mission';
  history.replaceState(null,'',playRoute(owner.id,progress.mode));
  const saved=save();
  modal.close();
  renderGame();
  $('.tabs')?.scrollIntoView({block:'start',behavior:'instant'});
  return saved;
}
function showResetConfirmation(owner,mode,back){
  showModal(`<h2>Reset this adventure?</h2>
    <p>Return to the first mission of <strong>${esc(owner.title)}</strong> (${mode}). This clears its progress and text notes. Journal photos stay on this device.</p>
    <div class="row"><button id="confirm-reset" class="danger">Reset this save</button><button id="cancel-reset" class="quiet">Cancel</button></div>`);
  on('#confirm-reset','click',()=>{
    if(replaceProgress(owner,freshState(owner.id,mode)))notify('Game reset. You’re back at the first mission.');
  });
  on('#cancel-reset','click',back);
  $('#cancel-reset').focus();
}
function showHelp(){showModal(`<h2>A field guide for curious minds</h2><p>Choose an adventure and follow its current mission. The demo uses simulated arrivals and markers. Field play needs an organizer-configured route and a phone with location enabled.</p><h3>Permissions & privacy</h3><p>Location checks happen on this device. Camera access is optional for QR scanning; your phone camera can open the same links. Microphone access is optional for CipherWave. Recordings are processed in memory and are not uploaded.</p><p>Progress and text notes are stored in this browser. Photos use local IndexedDB. Clearing browser data removes these saves. A short code transfers gameplay progress. Download a full backup to transfer your text notes, and save photos separately.</p><p>GitHub Pages serves the app. Fonts and the optional Leaflet map library load from external services; OpenStreetMap receives tile requests for the viewed area. This app has no analytics or game-data server. It needs a connection to load; offline play is not guaranteed.</p><h3>On the trail</h3><p>Walk, stay on approved paths, and look up from the screen. Children should play with an adult. The pool and processor are story locations: use organizer-prepared props in approved areas, away from water and real equipment. Never enter equipment enclosures or mix chemicals.</p><h3>Having trouble?</h3><p>GPS and microphone need HTTPS on a phone. A local Wi-Fi HTTP address does not provide that. If GPS is inaccurate, wait outdoors or ask the organizer for a checkpoint override. For QR trouble, enter the printed marker code.</p><p>Organizer access uses a convenience PIN, initially 1980. Because this is a static game, its answers and PIN are visible in the downloaded source.</p>`);}
function openOrganizer(){
  if(organizerOpen){renderOrganizer();return;}
  showModal('<h2>Organizer access</h2><p>Enter your four-digit organizer PIN. Hint: Saturday morning cartoons and Marty McFly’s decade.</p><form id="pin-form"><label for="pin">PIN</label><input id="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" type="password" required><button style="margin-top:12px">Open organizer tools</button></form>');
  on('#pin-form','submit',e=>{e.preventDefault();if($('#pin').value===String(settings.organizerPin)){organizerOpen=true;renderOrganizer();}else notify('That PIN did not match.');});
}
function renderOrganizer(){
  showModal(`<h2>Organizer’s desk</h2><p class="fine">Controls change this device only. Download settings and include them in your deployment to configure every player’s device.</p><div class="row"><button id="setup" class="quiet">Setup & readiness</button><button id="markers" class="quiet">Printable marker links</button><button id="encoder" class="quiet">Audio encoder</button></div>${hunt?`<h3 style="margin-top:25px">${esc(hunt.title)} · ${state.mode}</h3><p>Manual controls are for route problems and supervised testing.</p><div class="row"><button id="skip" class="quiet" ${!stage()?'disabled':''}>Complete current checkpoint</button><button id="untimed" class="quiet">${untimed?'Enable':'Disable'} sensor timer</button><button id="reset" class="danger">Reset this adventure save</button></div><label for="jump">Jump to checkpoint (changes saved progress)</label><select id="jump">${hunt.stages.map((s,i)=>`<option value="${i}" ${i===state.completed.length?'selected':''}>${i+1}. ${esc(s.title)}</option>`).join('')}</select><button id="jump-go" class="quiet" style="margin:10px">Jump</button>`:'<p>Open an adventure to access checkpoint overrides and reset controls.</p>'}<p><button id="lock" class="text-button">Lock organizer tools</button></p>`);
  on('#setup','click',renderSetup);on('#markers','click',renderMarkers);on('#encoder','click',renderEncoder);
  on('#skip','click',()=>{modal.close();complete();});on('#untimed','click',()=>{untimed=!untimed;notify(untimed?'Sensor timer disabled for this session.':'Sensor timer enabled.');modal.close();renderGame();});
  on('#jump-go','click',()=>{const index=Number($('#jump').value);state.completed=hunt.stages.slice(0,index).map(s=>s.id);delete state.cooling;riddleReplies=null;state.timer=null;demoArrived=false;save();modal.close();renderGame();});
  on('#reset','click',()=>showResetConfirmation(hunt,state.mode,renderOrganizer));on('#lock','click',()=>{organizerOpen=false;modal.close();});
}
function renderSetup(){
  showModal(`<h2>Setup & readiness</h2><p><a class="setup-builder-link" href="setup.html">Open guided setup &amp; clickable map →</a></p><p class="fine">Place pins and answer questions without editing JSON. Download your configuration to attach in chat.</p>${hunts.map(h=>{const problems=settingsProblems(settings,h.id);return `<h3>${esc(h.title)}</h3>${problems.length?`<ul>${problems.map(p=>`<li>${esc(p)}</li>`).join('')}</ul>`:'<p>✓ Required fields are filled. Walk the route and verify permissions before inviting players.</p>'}`;}).join('')}<details><summary>How to fill the settings</summary><p>Replace each null location with {"lat": 28.12345, "lng": -81.12345} using your actual approved point. For Howell, supply each location riddle and accepted answer, the missing tools, and the prize reveal. For the pirate hunt, supply all five questions, options, and matching answers.</p><p>Download the result as content/hunt-settings.json for deployment. A local browser save is only for testing this device.</p></details><label for="settings-json">Hunt settings JSON</label><textarea id="settings-json" rows="15" spellcheck="false"></textarea><div class="row" style="margin-top:12px"><button id="save-settings">Save on this device</button><button id="download-settings" class="quiet">Download settings</button><button id="clear-settings" class="quiet">Use deployed settings</button></div><p id="settings-result" role="status"></p>`);
  $('#settings-json').value=JSON.stringify(settings,null,2);
  const parse=()=>parseSetupConfig($('#settings-json').value);
  on('#save-settings','click',safeRun(()=>{const value=parse();localStorage.setItem('hidden-trails:settings',JSON.stringify(value));settings=value;hunts=createHunts(source,settings);if(hunt)hunt=hunts.find(h=>h.id===hunt.id);$('#settings-result').textContent='Saved on this device. Reopen Setup to refresh the readiness list. Download and deploy this file to share it with players.';if(hunt)renderGame();else renderHome();}));
  on('#download-settings','click',safeRun(()=>download('hunt-settings.json',JSON.stringify(parse(),null,2))));
  on('#clear-settings','click',safeRun(async()=>{const response=await fetch('content/hunt-settings.json',{cache:'reload'});if(!response.ok)throw Error('Could not reload deployed settings.');const deployed=parseSetupConfig(await response.text());const next=createHunts(source,deployed);localStorage.removeItem('hidden-trails:settings');settings=deployed;hunts=next;if(hunt)hunt=hunts.find(h=>h.id===hunt.id);renderSetup();if(hunt)renderGame();else renderHome();}));
}
function renderMarkers(){
  const base=new URL('./',location.href);base.hash='';base.search='';
  showModal(`<h2>Access markers</h2><p><a href="assets/quantum-chip-qr-sheet.svg" target="_blank" rel="noopener">Print the Nosy T, Lake Mystery, and GATOR QR labels ↗</a></p><p>For the other stops, encode each URL into a QR label and mount it on its matching Quantum AI chip. Print the plain code under each QR as a fallback. The pirate treasure marker also supports NFC.</p>${hunts.map(h=>`<h3>${esc(h.title)}</h3>${h.stages.filter(s=>s.token).map(s=>`<p><strong>${esc(s.title)}</strong><br><code>${esc(s.token)}</code><br><a class="code" href="${esc(base.href+'#/unlock/'+s.token)}">${esc(base.href+'#/unlock/'+s.token)}</a></p>`).join('')}`).join('')}<p class="fine">Generate the QR labels using your deployed HTTPS address. Alpha, Bravo, and Charlie use GPS for activation.</p>`);
}
function renderEncoder(){
  showModal('<h2>CipherWave encoder</h2><p>Creates an audible signal with an opening synchronization tone, repeated characters, and a checksum. This is a game cipher, not encryption.</p><label for="message">Message (printable ASCII, up to 120 characters)</label><textarea id="message" maxlength="120"></textarea><div class="row" style="margin-top:12px"><button id="encode-download">Download WAV</button><button id="encode-preview" class="quiet">Play preview</button></div><p class="fine">Start at a comfortable volume. Allow a second of recording before playback and capture the complete signal. Very long messages may exceed the 60-second microphone recording limit; use a file upload.</p>');$('#message').value=settings.howell.shutdownPhrase;
  const encode=()=>{const signal=encodeSignal($('#message').value);return wavBytes(signal.samples,signal.sampleRate);};on('#encode-download','click',safeRun(()=>download('cipherwave-signal.wav',encode(),'audio/wav')));on('#encode-preview','click',safeRun(async()=>{signalAudio?.pause();if(signalUrl)URL.revokeObjectURL(signalUrl);signalUrl=URL.createObjectURL(new Blob([encode()],{type:'audio/wav'}));signalAudio=new Audio(signalUrl);await signalAudio.play();}));
}
boot();

