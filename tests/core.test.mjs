import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHunts} from '../adventures/hunts.js';
import {freshState,encodeProgress,encodeShortProgress,decodeProgress,distance,withinRange,settingsProblems} from '../lib/core.js';
import {earnedJournalEntries} from '../lib/howell-route.js';
import {encodeSignal,encodeRepeatedSignal,decodeSignal,wavBytes} from '../lib/cipher.js';
const settings=JSON.parse(await readFile(new URL('../content/hunt-settings.json',import.meta.url)));
const source=JSON.parse(await readFile(new URL('../content/steve-transmissions.json',import.meta.url)));
const hunts=createHunts(source,settings);
const howellIds=['activation','security','lake','gator','sensors','processor','treasure'];

test('Howell uses the requested route and seven distinct chip markers',()=>{
  const stages=hunts[0].stages;
  assert.deepEqual(stages.map(s=>s.id),howellIds);
  assert.equal(new Set(stages.map(s=>s.token)).size,stages.length);
  assert.ok(stages.every(s=>s.coolingNode&&s.demoText&&s.demoAnswer&&s.artifact));
  assert.equal(stages.find(s=>s.location==='pool').type,'nodes');
});

test('Pirate stages retain their recorded narration',async()=>{
  const stages=hunts[1].stages;
  assert.equal(stages.length,6);
  for(const stage of stages){
    const wav=await readFile(new URL('../'+stage.audio,import.meta.url));
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.toString('ascii',8,12),'WAVE');
  }
});

test('full backups preserve notes and timed captures and validate checkpoint order',()=>{
  const state=freshState('howell','demo');
  state.completed=howellIds.slice(0,4);
  state.notes=[{text:'A clue! 🗺️ café',at:Date.now()}];
  state.cooling={stage:'sensors',phase:'cooled'};
  state.timer={deadline:Date.now()+10000,captured:['alpha']};
  assert.deepEqual(decodeProgress(encodeProgress(state),hunts),state);
  assert.throws(()=>decodeProgress('HT1.garbage',hunts));
  assert.throws(()=>decodeProgress(encodeProgress({...state,completed:['treasure']}),hunts));
  assert.throws(()=>decodeProgress(encodeProgress({...state,cooling:{stage:'sensors',phase:'locate'}}),hunts),/sweep progress/);
});

test('legacy Howell saves and transfer codes preserve journal notes and completed stops through Lake Mystery',()=>{
  const legacy={...freshState('howell','demo'),completed:['activation','security','map'],notes:[{text:'Legacy notes',at:Date.now()}]};
  delete legacy.route;
  const restored=decodeProgress(encodeProgress(legacy),hunts);
  assert.deepEqual(restored.completed,howellIds.slice(0,3));
  assert.deepEqual(restored.notes,legacy.notes);
  assert.deepEqual(decodeProgress('H100000AJ2',hunts).completed,restored.completed);
});

test('GPS checks require fresh, accurate fixes within configured range',()=>{
  const p={lat:28.6865,lng:-81.2443,at:100000,accuracy:8};
  assert.equal(distance(p,p),0);assert.ok(distance(p,{lat:p.lat+.001,lng:p.lng})>110);
  assert.ok(withinRange(p,p,18,100001));assert.equal(withinRange({...p,accuracy:40},p,18,100001),false);assert.equal(withinRange(p,p,18,121000),false);
});
test('all chip phases survive short and full transfers and belong to the current stage',()=>{
  for(const phase of ['solved','locate','detected','cooled']){
    const state={...freshState('howell','demo'),completed:['activation'],cooling:{stage:'security',phase}};
    assert.deepEqual(decodeProgress(encodeProgress(state),hunts),state);
    assert.deepEqual(decodeProgress(encodeShortProgress(state,hunts),hunts).cooling,state.cooling);
    assert.throws(()=>decodeProgress(encodeProgress({...state,completed:['activation','security']}),hunts),/cooling checkpoint/);
  }
});

test('the original fragment stops and the processor override survive progress saves',()=>{
  const stages=hunts[0].stages;
  const fragments=stages.filter(s=>s.passphraseFragment);
  assert.deepEqual(fragments.map(s=>s.id),['security','sensors','processor']);
  assert.equal(fragments.map(s=>s.passphraseFragment).join(' '),settings.howell.shutdownPhrase);
  const processor={...freshState('howell','demo'),completed:howellIds.slice(0,5),
    cooling:{stage:'processor',phase:'override'},journalRead:['security','processor']};
  assert.deepEqual(earnedJournalEntries(processor,stages).filter(s=>s.passphraseFragment).map(s=>s.id),fragments.map(s=>s.id));
  assert.deepEqual(decodeProgress(encodeProgress(processor),hunts),processor);
  assert.deepEqual(decodeProgress(encodeShortProgress(processor,hunts),hunts).cooling,processor.cooling);
  assert.throws(()=>encodeShortProgress({...processor,completed:['activation'],cooling:{stage:'security',phase:'override'}},hunts),/override/);
});

test('ten-character codes transfer sweep captures and pirate progress and catch typos',()=>{
  const now=Date.now();
  const sweep={...freshState('howell','field'),completed:howellIds.slice(0,4),hints:{activation:1,sensors:2},
    cooling:{stage:'sensors',phase:'cooled'},timer:{deadline:now+42000,captured:['bravo']}};
  const code=encodeShortProgress(sweep,hunts,now);
  const restored=decodeProgress(code.toLowerCase(),hunts);
  assert.equal(code.length,10);
  assert.deepEqual(restored.completed,sweep.completed);
  assert.deepEqual(restored.hints,sweep.hints);
  assert.deepEqual(restored.cooling,sweep.cooling);
  assert.deepEqual(restored.timer.captured,['bravo']);
  assert.ok(restored.timer.deadline>=now+42000);
  assert.throws(()=>decodeProgress(code.slice(0,-1)+(code.at(-1)==='0'?'1':'0'),hunts),/10-character/);
  const pirate={...freshState('pirate','demo'),completed:['clue1','clue2'],hints:{clue2:2}};
  const reopened=decodeProgress(encodeShortProgress(pirate,hunts),hunts);
  assert.equal(reopened.hunt,'pirate');
  assert.deepEqual(reopened.completed,pirate.completed);
  assert.deepEqual(reopened.hints,pirate.hints);
});

test('route readiness identifies placeholders and accepts completed setups',()=>{
  const problems=settingsProblems(settings,'howell');
  assert.ok(!problems.some(p=>p.includes('coordinates for GATOR')));
  const missingGator=structuredClone(settings);
  missingGator.howell.locations.gator=null;
  assert.ok(settingsProblems(missingGator,'howell').some(p=>p.includes('coordinates for GATOR')));
  assert.ok(problems.some(p=>p.includes('riddle and accepted answer for SNAVE')));
  const complete=structuredClone(settings);
  for(const config of [complete.howell,complete.pirate]){
    for(const key of Object.keys(config.locations))config.locations[key]={lat:28.6,lng:-81.2};
  }
  for(const mission of Object.values(complete.howell.missions))Object.assign(mission,{riddle:'Where is the chip?',answer:'The station',reward:'Test tool'});
  complete.howell.prize='Pick up the prize from the organizer.';
  complete.pirate.clues=complete.pirate.clues.map(c=>({...c,question:'Which color?',options:['Red','Blue'],answer:'Red'}));
  assert.deepEqual(settingsProblems(complete,'howell'),[]);
  assert.deepEqual(settingsProblems(complete,'pirate'),[]);
});

test('CipherWave round trips clean signals and non-grid leading silence',()=>{
  for(const message of ['TRUST YOUR TEAM','SOS 123!','A','PLANTS AND MACHINES']){
    const {samples,sampleRate}=encodeSignal(message);assert.equal(decodeSignal(samples,sampleRate),message);
    const shifted=new Float32Array(samples.length+Math.round(.373*sampleRate));shifted.set(samples,Math.round(.373*sampleRate));assert.equal(decodeSignal(shifted,sampleRate),message);
    const wav=new DataView(wavBytes(samples,sampleRate));assert.equal(wav.getUint32(24,true),sampleRate);assert.equal(wav.getUint32(40,true),samples.length*2);
  }
});
test('CipherWave rejects silence and supports moderate noise / gain changes',()=>{
  const {samples,sampleRate}=encodeSignal('HELLO AGENTS');let seed=7;
  const noisy=Float32Array.from(samples,s=>{seed=(seed*16807)%2147483647;return s*.55+(seed/2147483647-.5)*.025;});
  assert.equal(decodeSignal(noisy,sampleRate),'HELLO AGENTS');assert.throws(()=>decodeSignal(new Float32Array(sampleRate),sampleRate));assert.throws(()=>encodeSignal('🔒'));
});
test('The Agency recording repeats two independently decodable packets',()=>{
  for(const phrase of [settings.howell.shutdownPhrase,'A'.repeat(120)]){
    const single=encodeSignal(phrase);
    const repeated=encodeRepeatedSignal(phrase);
    assert.ok(repeated.samples.length/repeated.sampleRate<90);
    assert.equal(decodeSignal(repeated.samples,repeated.sampleRate),phrase);
    assert.equal(decodeSignal(repeated.samples.subarray(single.samples.length/2),repeated.sampleRate),phrase);
  }
});
