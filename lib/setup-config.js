import {coordinates} from './core.js';
import {howellRoute} from './howell-route.js';
// Incomplete routes are valid drafts. Structural errors must not enter game storage.
export function parseSetupConfig(text){
  const config=JSON.parse(text);
  if(!config||!/^\d{4}$/.test(String(config.organizerPin)))throw Error('The configuration needs a four-digit organizer PIN.');
  for(const id of ['howell','pirate']){
    const value=config[id];if(!value||!value.locations||typeof value.locations!=='object')throw Error('Missing '+id+' locations.');
    if(id==='howell')for(const key of ['snave','lake','gator'])if(!Object.hasOwn(value.locations,key))value.locations[key]=null;
    const keys=id==='howell'?[...howellRoute.map(s=>s.location),'alpha','bravo','charlie']:['clue1','clue2','clue3','clue4','clue5','treasure'];
    for(const key of keys)if(value.locations[key]!==null&&!coordinates(value.locations[key]))throw Error('Invalid coordinates for '+key+'.');
    if(!Number.isFinite(value.arrivalRadiusMeters)||value.arrivalRadiusMeters<5||value.arrivalRadiusMeters>150)throw Error('Arrival radius must be 5–150 meters.');
  }
  const h=config.howell;
  h.prize??='';
  h.missions??={};
  if(typeof h.prize!=='string'||typeof h.missions!=='object'||Array.isArray(h.missions))throw Error('Invalid Howell prize or mission fields.');
  for(const {location} of howellRoute){
    const mission=h.missions[location]??{};
    if(typeof mission!=='object'||Array.isArray(mission))throw Error('Invalid mission details for '+location+'.');
    for(const key of ['riddle','answer','reward']){
      mission[key]??='';
      if(typeof mission[key]!=='string')throw Error('Invalid '+key+' for '+location+'.');
    }
    if(mission.answer.length>120)throw Error('Location answers must be 120 characters or fewer.');
    h.missions[location]=mission;
  }
  h.shutdownPhrase??='MANKIND BEFORE MACHINES';
  if(typeof h.shutdownPhrase!=='string')throw Error('Invalid optional CipherWave phrase.');
  if(!Number.isFinite(h.sensorSeconds)||h.sensorSeconds<30||h.sensorSeconds>900||!Number.isFinite(h.captureRadiusMeters)||h.captureRadiusMeters<5||h.captureRadiusMeters>100)throw Error('Check sensor timing and capture radius.');
  if(!Array.isArray(config.pirate.clues)||config.pirate.clues.length!==5||config.pirate.clues.some(c=>!c||![c.title,c.question,c.answer].every(v=>typeof v==='string')||!Array.isArray(c.options)||c.options.some(v=>typeof v!=='string')))throw Error('The configuration needs five pirate clue records.');
  return config;
}
