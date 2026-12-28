import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {howellRoute} from '../lib/howell-route.js';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
const context=await browser.newContext({viewport:{width:390,height:844}});
// Version 1-L QR for HS-A1-4J7K, drawn into a synthetic camera feed.
const markerRows=`111111100100101111111
100000101001001000001
101110100100001011101
101110101001001011101
101110100011101011101
100000101110101000001
111111101010101111111
000000000011100000000
111110111100110101010
010100011010101100110
100110110011001001010
100101001100000100100
001001111001011000001
000000001011110011000
111111101110111101110
100000100101110001101
101110101000100010101
101110101110101110100
101110101101011101100
100000101110000000100
111111101011000101010`.split('\n');
await context.addInitScript(rows=>{
  navigator.geolocation.watchPosition=callback=>{
    window.sendTestFix=(lat,lng,accuracy=4,age=0)=>callback({
      coords:{latitude:lat,longitude:lng,accuracy},timestamp:Date.now()-age
    });
    queueMicrotask(()=>window.sendTestFix(28.688,-81.244408));
    return 1;
  };
  navigator.geolocation.clearWatch=()=>{delete window.sendTestFix;};
  navigator.mediaDevices.getUserMedia=async()=>{
    const canvas=document.createElement('canvas');
    canvas.width=320;
    canvas.height=240;
    const paint=canvas.getContext('2d');
    paint.fillStyle='white';
    paint.fillRect(0,0,320,240);
    const stream=canvas.captureStream(12);
    window.clearTestMarker=()=>{
      paint.fillStyle='white';
      paint.fillRect(0,0,320,240);
    };
    window.drawTestMarker=(angle=0)=>{
      window.clearTestMarker();
      paint.save();
      paint.translate(163,113);
      paint.rotate(angle);
      paint.fillStyle='black';
      rows.forEach((row,y)=>[...row].forEach((bit,x)=>{if(bit==='1')paint.fillRect(-63+x*6,-63+y*6,6,6);}));
      paint.restore();
    };
    return stream;
  };
  const Audio=window.AudioContext;
  window.testNotes=[];
  window.AudioContext=class extends Audio {
    createOscillator(){
      const oscillator=super.createOscillator();
      const start=oscillator.start.bind(oscillator);
      oscillator.start=(...args)=>{window.testNotes.push(oscillator.frequency.value);start(...args);};
      return oscillator;
    }
  };
},markerRows);
const page=await context.newPage();
page.setDefaultTimeout(8000);
const errors=[];
page.on('pageerror',error=>errors.push(error.stack));
const base='http://localhost:4173';
const click=name=>page.getByRole('button',{name,exact:true}).click();
const answer=async text=>{await page.getByLabel('Your answer').fill(text);await click('Send');};
const arrival=page.locator('#arrival-check-in');
const current=page.locator('#current-location-name');
const unread=page.locator('[data-tab="mission"] .steve-unread-dot');
const banner=page.locator('#steve-banner');
const settings=JSON.parse(await readFile('content/hunt-settings.json','utf8'));

try{
  await page.goto(base+'/#/play/howell/demo');
  await page.getByRole('heading',{name:'STEVE',exact:true}).waitFor();
  await banner.waitFor();
  assert.equal(await unread.isVisible(),true);
  await banner.click();
  assert.equal(await unread.isVisible(),false);
  const title=page.locator('#steve-chat-title');
  const fullName=page.locator('#steve-full-name');
  const avatar=page.locator('.steve-channel-icon');
  const chat=page.locator('.steve-chat');
  const readClue=page.getByRole('button',{name:'Read clue aloud',exact:true});
  assert.equal(await page.locator('.steve-header-controls').getByRole('button',{name:'Read clue aloud'}).count(),1);
  assert.equal(await readClue.locator('.steve-speaker-icon').isVisible(),true);
  await page.evaluate(()=>{
    speechSynthesis.speak=utterance=>{window.testNarratedClue=utterance.text;utterance.onstart();};
    speechSynthesis.cancel=()=>{};
  });
  await readClue.click();
  const stopReading=page.getByRole('button',{name:'Stop reading',exact:true});
  assert.equal(await stopReading.locator('.steve-stop-icon').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.testNarratedClue),await page.locator('#riddle-message p').textContent());
  await stopReading.click();
  assert.equal(await readClue.locator('.steve-speaker-icon').isVisible(),true);
  assert.equal(await title.getAttribute('aria-expanded'),'false');
  await title.hover();
  await fullName.waitFor();
  assert.equal(await fullName.textContent(),'Synthetic Telephonic Executive Virtual Entity');
  await page.mouse.move(2,2);
  await fullName.waitFor({state:'hidden'});
  await title.click();
  await page.mouse.move(2,2);
  assert.equal(await fullName.isVisible(),true);
  await page.locator('.steve-status').click();
  await fullName.waitFor({state:'hidden'});
  await title.focus();
  await page.keyboard.press('Enter');
  await fullName.waitFor();
  await page.keyboard.press('Escape');
  await fullName.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('.steve-channel-icon').naturalWidth>0);
  assert.equal(await avatar.getAttribute('src'),'assets/steve-profile-green.png');
  const openingPalette=await chat.evaluate(node=>getComputedStyle(node).backgroundImage);
  assert.equal(await current.textContent(),'Pending');
  assert.equal(await arrival.isVisible(),false);
  await answer('Wrong answer');
  await page.locator('.steve-message.player').getByText('Wrong answer',{exact:true}).waitFor();
  await page.getByText('That answer doesn’t match.',{exact:false}).waitFor();
  await mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/mission-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const stagePalettes=new Set();
  for(const stop of howellRoute){
    if(stop.id!=='treasure')stagePalettes.add(await chat.evaluate(node=>getComputedStyle(node).backgroundImage));
    assert.equal(await avatar.getAttribute('src'),'assets/steve-profile-green.png');
    await answer(stop.answer.toLowerCase());
    await click('Simulate arrival');
    await arrival.waitFor();
    assert.ok(await arrival.isEnabled());
    assert.equal(await page.locator('#cooling-scanner').count(),0);
    await arrival.click();
    assert.equal(await current.textContent(),stop.short);
    assert.equal(await unread.isVisible(),true);
    await click('Open Heat Scanner');
    assert.equal(await page.locator('#initiate-cooling').isVisible(),false);
    await click('Simulate marker scan');
    const hologram=page.locator('canvas.heat-scanner-hologram[data-tracking="demo"]');
    await hologram.waitFor();
    assert.equal(await hologram.getAttribute('data-temperature'),'200');
    await click('Cool chip');
    assert.equal(await hologram.getAttribute('data-temperature'),'80');
    await page.locator('#scanner-steve-banner').waitFor();
    if(stop.id==='security'){
      const fragmentAlert=page.locator('#scanner-journal-banner');
      await fragmentAlert.waitFor();
      await fragmentAlert.click();
      const entry=page.locator('#journal-entry-security');
      await entry.locator('code').waitFor();
      assert.equal(await page.locator('#journal-fragments details').count(),0);
      assert.equal(await page.locator('#journal-fragments [data-journal-entry]').count(),1);
      assert.equal(await entry.locator('code').textContent(),settings.howell.shutdownPhrase.split(' ')[0]);
      await entry.locator('.journal-unread-dot').waitFor({state:'hidden'});
      await page.reload();
      await click('Journal');
      assert.equal(await page.locator('#journal-entry-security .journal-unread-dot').isVisible(),false);
      assert.equal(await page.locator('#journal-entry-activation .journal-unread-dot').isVisible(),true);
      await click('Mission');
      await click('Read next clue →');
      continue;
    }
    if(stop.id==='activation'){
      await page.locator('#scanner-steve-banner').click();
      assert.equal(await unread.isVisible(),false);
      await page.getByText('Mega AI Chip 01 is stable at 80°F. Ready for the next transmission?',{exact:true}).waitFor();
      await click('Read next clue →');
      await banner.waitFor();
      continue;
    }
    if(stop.id==='sensors'){
      await click('Open sensor sweep');
      await click('Begin sensor sweep');
      await page.getByRole('button',{name:'Activate sensor',exact:true}).first().click();
      await page.reload();
      await page.getByRole('button',{name:'Activated ✓',exact:true}).waitFor();
      for(let index=0;index<2;index++)await page.getByRole('button',{name:'Activate sensor',exact:true}).first().click();
      await page.locator('#journal-banner').waitFor();
    }else if(stop.id==='processor'){
      const preOverridePalette=await chat.evaluate(node=>getComputedStyle(node).backgroundImage);
      await click('Open incoming transmission');
      await page.locator('[data-story-audio][src$="06-steve-override.wav"]').waitFor();
      const agency=page.locator('.steve-message.agency').filter({has:page.locator('[data-story-audio][src$="06a-independent-signal.wav"]')});
      await agency.waitFor();
      assert.equal(await agency.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(16, 46, 37)');
      assert.equal(await avatar.getAttribute('src'),'assets/steve-profile-red.png');
      await page.waitForFunction(()=>document.querySelector('.steve-channel-icon').naturalWidth>0);
      assert.equal(await chat.evaluate(node=>node.style.getPropertyValue('--steve-heat')),'100%');
      assert.notEqual(await chat.evaluate(node=>getComputedStyle(node).backgroundImage),preOverridePalette);
      await page.getByLabel('Shutdown passphrase').fill('Wrong phrase');
      await click('Shut STEVE down');
      await page.getByText('The override is still running.',{exact:false}).waitFor();
      await click('Open Journal');
      const entries=page.locator('#journal-fragments [data-journal-entry]');
      assert.equal(await entries.count(),3);
      const parts=[];
      for(const entry of await entries.all()){
        assert.equal(await entry.locator('code').isVisible(),true);
        parts.push(await entry.locator('code').textContent());
      }
      assert.equal(parts.join(' '),settings.howell.shutdownPhrase);
      assert.equal(await page.evaluate(async()=>(await document.fonts.load('16px Silkscreen')).length),1);
      await page.locator('#journal-fragments').screenshot({path:'test-results/transmission-fragments-mobile.png'});
      await click('Return to shutdown prompt');
      await click('Open CipherWave');
      await click('Decode Agency signal');
      await page.locator('#decoded').getByText(settings.howell.shutdownPhrase,{exact:true}).waitFor();
      await click('Return to shutdown prompt');
      await page.getByLabel('Shutdown passphrase').fill(parts.join(' '));
      await click('Shut STEVE down');
      await page.locator('[data-story-audio][src$="07-agency-restored.wav"]').waitFor();
      assert.equal(await avatar.getAttribute('src'),'assets/steve-profile-green.png');
      assert.equal(await chat.evaluate(node=>getComputedStyle(node).backgroundImage),openingPalette);
    }else{
      await click(stop.id==='treasure'?'Reveal the prize':'Read next clue →');
    }
  }
  assert.equal(stagePalettes.size,6);
  await page.getByRole('heading',{name:'Mission complete',exact:true}).waitFor();
  await click('Open your journal →');
  await page.locator('#note').fill('Team Ω found the prize 🗺️');
  await click('Save note');
  await page.getByText('Team Ω found the prize 🗺️').waitFor();
  await page.locator('#photo').setInputFiles('test-results/mission-mobile.png');
  await page.locator('.note-photo').waitFor();
  await click('Delete photo');
  await page.locator('.note-photo').waitFor({state:'detached'});
  await click('Field kit');
  await click('Export / restore progress');
  const code=await page.locator('#export-code').inputValue();
  assert.equal(code.length,10);
  await page.locator('#restore-code').fill(code.toLowerCase());
  await click('Review restore');
  await click('Replace save & restore');
  await page.getByRole('heading',{name:'Mission complete',exact:true}).waitFor();

  await page.goto(base+'/#/play/pirate/demo');
  for(let index=0;index<5;index++){
    await click('Simulate arrival');
    await click('Skull and crossbones');
  }
  await click('Simulate arrival');
  await click('Simulate marker scan');
  await page.getByRole('heading',{name:'A treasure worthy of a captain.',exact:true}).waitFor();

  for(const stop of howellRoute)settings.howell.missions[stop.location]={riddle:'Find '+stop.short,answer:stop.answer,reward:stop.tool};
  settings.howell.prize='Pick up the prize from the organizer.';
  await page.evaluate(config=>localStorage.setItem('hidden-trails:settings',JSON.stringify(config)),settings);
  await page.goto(base+'/?test=field#/play/howell/field');
  const decodedSheet=await page.evaluate(async()=>{
    await import('/lib/qr/jsQR.js');
    const labels=new Image();
    const response=await fetch('/assets/quantum-chip-qr-sheet.svg');
    if(!response.ok)throw Error('QR sheet could not be loaded.');
    const url=URL.createObjectURL(new Blob([await response.text()],{type:'image/svg+xml'}));
    labels.src=url;
    await labels.decode();
    URL.revokeObjectURL(url);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=174;
    const painter=canvas.getContext('2d',{willReadFrequently:true});
    return [188,423,658].map(y=>{
      painter.drawImage(labels,72,y,174,174,0,0,174,174);
      return window.jsQR(painter.getImageData(0,0,174,174).data,174,174)?.data;
    });
  });
  assert.deepEqual(decodedSheet,howellRoute.slice(1,4).map(stop=>stop.token));
  await answer('SNAVE');
  await click('Enable location');
  await page.waitForFunction(()=>typeof window.sendTestFix==='function');
  const {lat,lng}=settings.howell.locations.snave;
  const fix=(offset,accuracy=4,age=0)=>page.evaluate(({lat,lng,offset,accuracy,age})=>window.sendTestFix(lat+offset,lng,accuracy,age),{lat,lng,offset,accuracy,age});
  await fix(.00010);
  assert.equal(await arrival.isVisible(),false);
  await fix(0,4,21000);
  assert.equal(await arrival.isVisible(),false);
  await fix(.00006);
  await arrival.waitFor();
  await page.waitForFunction(()=>window.testNotes.filter(note=>note>522&&note<524).length===1);
  await fix(.00010);
  await arrival.waitFor({state:'hidden'});
  await fix(0);
  await arrival.click();
  await page.waitForFunction(()=>window.testNotes.some(note=>Math.round(note)===1047));
  const notes=await page.evaluate(()=>window.testNotes.map(Math.round));
  assert.deepEqual(notes.filter(note=>[523,659,784,1047].includes(note)),[523,659,523,659,659,784,1047]);
  assert.ok(notes.includes(410)&&notes.includes(780)&&notes.includes(525));
  assert.equal(await current.textContent(),'SNAVE');
  await page.reload();
  assert.equal(await arrival.isVisible(),false);
  await page.getByRole('button',{name:'Open Heat Scanner',exact:true}).waitFor();
  assert.equal(await current.textContent(),'SNAVE');
  await click('Open Heat Scanner');
  await page.getByText('Enter a printed marker code',{exact:true}).click();
  await page.getByLabel('Marker code or link').fill('HS-QAI-02');
  await click('Scan marker');
  assert.equal(await page.locator('#initiate-cooling').isVisible(),false);
  await page.evaluate(()=>window.drawTestMarker());
  const liveHologram=page.locator('canvas.heat-scanner-hologram[data-tracking="marker"]');
  await liveHologram.waitFor();
  await page.evaluate(()=>window.clearTestMarker());
  await liveHologram.waitFor({state:'hidden'});
  await page.evaluate(()=>window.drawTestMarker(.26));
  await liveHologram.waitFor();
  await click('Cool chip');
  assert.equal(await liveHologram.getAttribute('data-temperature'),'80');
  await click('Read next clue →');
  await page.getByText('Find Nosy T',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed for both demos, Journal alerts and read status, the STEVE override and CipherWave, progress transfer, field GPS, and QR scanning.');
}finally{
  await browser.close();
}
