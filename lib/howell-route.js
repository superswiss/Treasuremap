export const howellRoute = [
  {id:'activation', location:'snave', title:'SNAVE Estates', short:'SNAVE', answer:'SNAVE', token:'HS-A1-4J7K', tool:'Heat Scanner'},
  {id:'security', location:'security', title:'Nosy T Security Center', short:'Nosy T', answer:'Nosy T', token:'HS-QAI-02', tool:'Field Map'},
  {id:'lake', location:'lake', title:'Lake Mystery', short:'Lake Mystery', answer:'Lake Mystery', token:'HS-QAI-03', tool:'[Lake Mystery tool pending]'},
  {id:'gator', location:'gator', title:'Graphic Accelerator and Technology Operational Research (GATOR) Station', short:'GATOR', answer:'GATOR', token:'HS-QAI-04', tool:'[GATOR Station tool pending]'},
  {id:'sensors', location:'pool', title:'Pool Data Center', short:'Pool Data Center', answer:'Pool Data Center', token:'HS-QAI-05', tool:'Sensor Map'},
  {id:'processor', location:'processor', title:'Pool Control Cell', short:'Pool Control Cell', answer:'Pool Control Cell', token:'HS-QAI-06', tool:'Underground Map'},
  {id:'treasure', location:'treasure', title:'The Enzone', short:'The Enzone', answer:'The Enzone', token:'HS-FINAL-EZ-8P4R', tool:'[Final tool pending]'}
];

export const howellPhases = ['solved','locate','detected','cooled','override'];

export function howellShutdownPhrase(config) {
  const phrase=typeof config.shutdownPhrase==='string'?config.shutdownPhrase.trim():'';
  return /^[\x20-\x7e]{1,120}$/.test(phrase||'')?phrase:'MANKIND BEFORE MACHINES';
}

export function earnedJournalEntries(state, stages) {
  return stages.filter(stage=>state.completed.includes(stage.id)||
    (stage.passphraseFragment&&state.cooling?.stage===stage.id&&['cooled','override'].includes(state.cooling.phase)&&stage.type!=='nodes'));
}

export function howellDetails(config, stop) {
  return {
    riddle: config.missions?.[stop.location]?.riddle?.trim() || '',
    answer: config.missions?.[stop.location]?.answer?.trim() || '',
    reward: config.missions?.[stop.location]?.reward?.trim() || ''
  };
}
