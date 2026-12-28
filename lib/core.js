import {earnedJournalEntries,howellDetails,howellPhases,howellRoute} from './howell-route.js';

export const VERSION = 1;
const legacyHowell = ['activation','security','lake','map','sensors','processor','reveal','countermeasure','treasure'];
export const normalize = value => String(value).trim().toUpperCase().replace(/\s+/g, ' ');
export function coordinates(value) {
  return value && Number.isFinite(value.lat) && Number.isFinite(value.lng) && Math.abs(value.lat) <= 90 && Math.abs(value.lng) <= 180;
}
export function distance(a, b) {
  const rad = n => n * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(Math.max(0, 1 - x)));
}
export function freshState(hunt, mode) {
  return { version: VERSION, hunt, mode, ...(hunt==='howell'?{route:2}:{}), completed: [], hints: {}, notes: [], timer: null, startedAt: Date.now() };
}
export function validateState(value, hunts) {
  const hunt = hunts.find(h => h.id === value?.hunt);
  if (!hunt || value.version !== VERSION || !['demo', 'field'].includes(value.mode)) throw Error('This is not a supported Hidden Trails progress code.');
  if (!Array.isArray(value.completed)) throw Error('The saved stage sequence is invalid.');
  const completed = [...value.completed];
  const legacy = hunt.id==='howell' && value.route===undefined;
  if (legacy) {
    // Earlier routes sometimes omitted Lake Mystery.
    if (completed[2]==='map') completed.splice(2,0,'lake');
    if (completed.some((id,i)=>id!==legacyHowell[i])) throw Error('The saved stage sequence is invalid.');
    completed.splice(3);
    const hints=Object.fromEntries(Object.entries(value.hints??{}).filter(([id])=>hunt.stages.some(s=>s.id===id)));
    const cooling=value.cooling?.stage==='security'&&completed.length===1&&['locate','cooled'].includes(value.cooling.phase)
      ? value.cooling : undefined;
    value={...value, route:2, hints, cooling, scanComplete:undefined, poolMapUnlocked:undefined, timer:null};
  }
  if (hunt.id==='howell' && value.route!==2) throw Error('This Howell route version is unsupported.');
  if (completed.length > hunt.stages.length || completed.some((id, i) => id !== hunt.stages[i].id)) throw Error('The saved stage sequence is invalid.');
  if (!value.hints || typeof value.hints !== 'object' || Array.isArray(value.hints) || Object.entries(value.hints).some(([id, n]) => !hunt.stages.some(s => s.id === id) || !Number.isInteger(n) || n < 0 || n > 3)) throw Error('Invalid hint data.');
  if (!Array.isArray(value.notes) || value.notes.length > 200 || value.notes.some(n => typeof n.text !== 'string' || n.text.length > 3000 || !Number.isFinite(n.at))) throw Error('Invalid journal data.');
  if (value.timer !== null && (!value.timer || !Number.isFinite(value.timer.deadline) || !Array.isArray(value.timer.captured) || new Set(value.timer.captured).size !== value.timer.captured.length || value.timer.captured.some(id => !['alpha', 'bravo', 'charlie'].includes(id)))) throw Error('Invalid timer data.');
  const state = { ...freshState(hunt.id,value.mode), completed, hints: { ...value.hints }, notes: value.notes.map(n => ({text:n.text, at:n.at})), timer: value.timer ? {deadline:value.timer.deadline, captured:[...value.timer.captured]} : null, startedAt: Number.isFinite(value.startedAt) ? value.startedAt : Date.now() };
  if (value.cooling !== undefined) {
    const current = hunt.stages[completed.length];
    if (!current?.coolingNode || value.cooling?.stage !== current.id || !howellPhases.includes(value.cooling.phase)) throw Error('Invalid cooling checkpoint progress.');
    if (value.cooling.phase==='override'&&current.id!=='processor') throw Error('Invalid STEVE override progress.');
    state.cooling = {stage:current.id,phase:value.cooling.phase};
  }
  if (state.timer && hunt.id==='howell' && (hunt.stages[completed.length]?.type!=='nodes' ||
      state.cooling?.phase!=='cooled' || state.timer.captured.length>=sensorIds.length)) throw Error('Invalid sweep progress.');
  if (hunt.id==='howell'&&value.journalRead!==undefined) {
    if(!Array.isArray(value.journalRead)||value.journalRead.some(id=>typeof id!=='string'))throw Error('Invalid Journal read status.');
    state.journalRead=earnedJournalEntries(state,hunt.stages).map(stage=>stage.id).filter(id=>value.journalRead.includes(id));
  }
  return state;
}
export function encodeProgress(state) {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  return 'HT1.' + btoa(Array.from(bytes, n => String.fromCharCode(n)).join(''));
}
const progressAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const progressHunts = ['howell','pirate'];
const sensorIds = ['alpha','bravo','charlie'];
const maxCodeStages = 9;

function progressChecksum(body) {
  let value = 0;
  for (const character of body) {
    value = (((value << 1) | (value >>> 4)) & 31) ^ progressAlphabet.indexOf(character);
  }
  return progressAlphabet[value];
}

export function encodeShortProgress(value, hunts, now = Date.now()) {
  const state = validateState(value, hunts);
  const hunt = hunts.find(item => item.id === state.hunt);
  if (!progressHunts.includes(state.hunt) || hunt.stages.length > maxCodeStages) throw Error('This adventure needs a full backup.');
  let payload = 0;
  const put = (value, bits) => { payload = payload * 2 ** bits + value; };
  const current = hunt.stages[state.completed.length];
  const seconds = state.timer && current?.type === 'nodes'
    ? Math.min(900, Math.max(0, Math.ceil((state.timer.deadline - now) / 1000))) : 0;
  const captures = seconds ? sensorIds.reduce((bits,id,i) => bits | (state.timer.captured.includes(id) ? 1 << i : 0), 0) : 0;
  const phase = howellPhases.indexOf(state.cooling?.phase)+1;

  put(phase >> 2, 1);
  put(progressHunts.indexOf(state.hunt), 1);
  put(state.mode === 'field' ? 1 : 0, 1);
  put(state.completed.length, 4);
  put(phase & 3, 2);
  for (let i = 0; i < maxCodeStages; i++) put(state.hints[hunt.stages[i]?.id] ?? 0, 2);
  put(seconds, 10);
  put(captures, 3);
  let body = '';
  for (let i = 0; i < 8; i++) {
    body = progressAlphabet[payload % 32] + body;
    payload = Math.floor(payload / 32);
  }
  const prefix=hunt.id==='howell'?'J':'H';
  return prefix + body + progressChecksum(prefix==='J'?prefix+body:body);
}

function decodeShortProgress(code, hunts) {
  const normalized = code.trim().toUpperCase().replaceAll('O','0').replace(/[IL]/g,'1');
  const body = normalized.slice(1,9);
  const invalid = () => Error('Enter a valid 10-character progress code.');
  const currentHowellCode=normalized[0]==='J';
  if (normalized.length !== 10 || !['H','J'].includes(normalized[0]) ||
      [...body].some(character => !progressAlphabet.includes(character)) ||
      normalized[9] !== progressChecksum(currentHowellCode?'J'+body:body)) throw invalid();
  let payload = [...body].reduce((value, character) => value * 32 + progressAlphabet.indexOf(character), 0);
  const take = bits => {
    const base = 2 ** bits;
    const value = payload % base;
    payload = Math.floor(payload / base);
    return value;
  };
  const captures = take(3);
  const seconds = take(10);
  const hintCounts = Array.from({length:maxCodeStages}, () => take(2)).reverse();
  const phase = take(2);
  const count = take(4);
  const mode = take(1) ? 'field' : 'demo';
  const huntId = progressHunts[take(1)];
  const highPhase = take(1);
  const hunt = hunts.find(item => item.id === huntId);
  const legacy = huntId==='howell'&&!currentHowellCode;
  const ids = legacy?legacyHowell:hunt?.stages.map(stage=>stage.id);
  if (payload || !ids || (currentHowellCode&&huntId!=='howell') || count > ids.length || seconds > 900 ||
      (!seconds && captures) || hintCounts.slice(ids.length).some(Boolean)) throw invalid();
  const state = freshState(hunt.id, mode);
  state.completed = ids.slice(0,count);
  state.hints = Object.fromEntries(ids.flatMap((id,i) => hintCounts[i] ? [[id,hintCounts[i]]] : []));
  if (legacy) {
    delete state.route;
    if (count===1 && (phase===1 || phase===2)) state.cooling={stage:'security',phase:phase===2?'cooled':'locate'};
    return validateState(state,hunts);
  }
  const current = hunt.stages[count];
  if (seconds) {
    if (current?.type !== 'nodes' || captures === 7) throw invalid();
    state.timer = {deadline:Date.now()+seconds*1000,captured:sensorIds.filter((_,i) => captures & (1<<i))};
  }
  const coolingPhase=phase+(highPhase<<2);
  if (coolingPhase>howellPhases.length) throw invalid();
  if (coolingPhase) state.cooling={stage:current?.id,phase:howellPhases[coolingPhase-1]};
  return validateState(state, hunts);
}

export function decodeProgress(code, hunts) {
  if (typeof code !== 'string' || code.length > 200000) throw Error('Enter a valid progress code.');
  code = code.trim();
  if (!code.startsWith('HT1.')) return decodeShortProgress(code, hunts);
  try { return validateState(JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Uint8Array.from(atob(code.slice(4).trim()), c => c.charCodeAt(0)))), hunts); }
  catch (error) { throw Error('Cannot restore this code. ' + error.message); }
}
export function withinRange(position, target, radius, now = Date.now()) {
  return coordinates(position) && coordinates(target) && now - position.at < 20000 && position.accuracy <= radius && distance(position, target) <= radius;
}
export function settingsProblems(settings, id) {
  const result = [], config = settings[id];
  if (!config || typeof config !== 'object') return ['Missing ' + id + ' settings.'];
  const keys = id === 'howell' ? ['alpha','bravo','charlie'] : ['clue1','clue2','clue3','clue4','clue5','treasure'];
  for (const key of keys) if (!coordinates(config.locations?.[key]) || (config.locations[key].lat === 0 && config.locations[key].lng === 0)) result.push('Set coordinates for ' + (key === 'lake' ? 'Lake Mystery' : key) + '.');
  if (!(config.arrivalRadiusMeters >= 5 && config.arrivalRadiusMeters <= 150)) result.push('Arrival radius must be 5–150 meters.');
  if (id === 'howell') {
    for (const stop of howellRoute) {
      const point=config.locations?.[stop.location];
      if (!coordinates(point) || (point.lat===0 && point.lng===0)) result.push('Set coordinates for '+stop.short+'.');
      const {riddle,answer,reward}=howellDetails(config,stop);
      if (!riddle || !answer) result.push('Supply the location riddle and accepted answer for '+stop.short+'.');
      if (stop.tool.startsWith('[') && !reward) result.push('Name the tool or ability unlocked at '+stop.short+'.');
    }
    if (typeof config.prize!=='string' || !config.prize.trim()) result.push('Describe where players will find the prize at The Enzone.');
    if (!(config.sensorSeconds >= 30 && config.sensorSeconds <= 900)) result.push('Sensor timer must be 30–900 seconds.');
    if (!(config.captureRadiusMeters >= 5 && config.captureRadiusMeters <= 100)) result.push('Capture radius must be 5–100 meters.');
  } else {
    if (!Array.isArray(config.clues) || config.clues.length !== 5) result.push('Supply five pirate clues.');
    else config.clues.forEach((clue, i) => {
      if (!clue.title?.trim() || !clue.question?.trim() || !Array.isArray(clue.options) || clue.options.length < 2 || clue.options.length > 6 || clue.options.some(x => typeof x !== 'string' || !x.trim()) || !clue.options.some(x => normalize(x) === normalize(clue.answer))) result.push('Complete pirate question, options, and answer #' + (i + 1) + '.');
    });
  }
  return result;
}
