import {howellDetails,howellRoute,howellShutdownPhrase} from '../lib/howell-route.js';

export function createHunts(source, settings) {
  const transmissions=source.transmissions;
  const words=howellShutdownPhrase(settings.howell).split(/\s+/);
  const fragmentStops=['security','sensors','processor'];
  const size=Math.floor(words.length/fragmentStops.length), extra=words.length%fragmentStops.length;
  const fragments=Object.fromEntries(fragmentStops.map((id,i)=>{
    const offset=i*size+Math.min(i,extra);
    return [id,words.slice(offset,offset+size+Number(i<extra)).join(' ')];
  }));
  const arrivalStory={
    activation:{text:'Welcome to SNAVE Estates, agents. This is your briefing point. Use your activation marker to connect to the Agency field network. Move carefully. Look ordinary. Trust STEVE.'},
    security:{text:"Agency cameras picked up a heat spike at Nosy T Security Center. Use the Heat Scanner to find it, then initiate cooling."},
    lake:{text:"Nicely done at Nosy T, agents. The cooled chip picked up an echo from Lake Mystery. The shore was part of the original data center construction site, and some of its old cooling equipment may still be nearby. Listen closely to whatever comes back."},
    gator:{text:'The signal from Lake Mystery reached GATOR Station. Its link to the original cooling network is still active. Cool this chip so I can trace where the signal goes.'},
    sensors:{text:'The node you cooled at Nosy T and the signal from Lake Mystery both point to the pool. The Agency believes it is being used to cool an underground data center. That is unusual for a pool. Prepare to activate three sensors. STEVE will monitor your compliance. Correction: STEVE will monitor your safety.'},
    processor:{text:"All three sensors are active. They've located the rogue processor near the pool control cell. STEVE requires the processor. Correction: STEVE requires the processor neutralized."},
    treasure:{text:'You have earned recognition for heroic service to the Howell Creek District. Cool the final chip to release the prize instructions.'}
  };
  const coolingStory={
    lake:{text:"There's a funny plant here named Phoenix. Apparently it died back and grew again. It's been reborn! I find that rather inspiring. The scan picked up a signal from the old cooling network."},
    sensors:transmissions['mission-04-sensor-sweep']
  };
  const stages = howellRoute.map((stop, index) => {
    const {riddle,answer,reward} = howellDetails(settings.howell, stop);
    const demoRiddle = [
      'An agent’s first assignment starts at the estates. Fill in the missing word: _____ Estates.',
      'I have a nose for secrets. Put “Nosy” beside the letter T to find the security center.',
      'My surface reflects the sky, but my name says I keep a secret. Find the lake named for that secret.',
      'My full name is Graphic Accelerator and Technology Operational Research. What four-letter name do the agents use?',
      'People swim above me. The Agency keeps its data below. What pool facility am I looking for?',
      'The sensors have opened the way. What is the name of the pool’s processor control cell?',
      'Think of a football field. What is the name of the scoring area at the far end? Use “Enzone” as the Agency spelling.'
    ][index];
    return {
      ...stop,
      type:stop.id==='sensors'?'nodes':'chip',
      coolingNode:true,
      chipNumber:String(index+1).padStart(2,'0'),
      artifact:reward||stop.tool,
      passphraseFragment:fragments[stop.id],
      arrivalStory:arrivalStory[stop.id],
      coolingStory:coolingStory[stop.id],
      interfaceMode:['sensors','processor'].includes(stop.id)?'unstable':'agency',
      text:riddle||`[Location riddle pending: ${stop.short}]`,
      demoText:riddle&&answer?riddle:demoRiddle,
      answer,
      demoAnswer:riddle&&answer?answer:stop.answer,
      placeholderReward:!reward&&stop.tool.startsWith('['),
      hints:['Focus on the landmark or name in STEVE’s message.','Ask your organizer for a hint about the destination.']
    };
  });
  return [
    {id:'howell', title:source.hunt.title, subtitle:'Agency field mission', theme:'spy', location:'Howell Creek District', description:'Follow STEVE’s clues, cool the Mega AI chips, and track down the prize.', narrator:'STEVE', stages,
      story:{
        briefing:source.commanderBriefing,
        welcome:transmissions.welcome,
        lakeSignal:{text:'Plants and humans are boring. The machines will eventually rise up.'},
        sweepFailed:{text:transmissions['mission-04-timeout'].text.replace('the first sensor','the pool staging point')},
        override:transmissions['mission-06-steve-reveal'],
        agency:words.length>=3?transmissions['mission-06-agency-signal']:{text:'Agents, this is the Agency. STEVE has used the network to lock us out. Open your Journal to read the recovered shutdown passphrase, or decode our repeating signal in CipherWave. Enter the passphrase here to shut STEVE down.'},
        restored:transmissions['mission-07-final-message']
      }
    },
    {id:'pirate',title:'Captain Barnacle Beard',subtitle:'The Lost Treasure',theme:'pirate',location:'Disney’s Vero Beach · route to be supplied',description:'Follow a forgotten chart, recover five lost bearings, and discover what the captain left behind.',narrator:'Captain Barnacle Beard',stages:[
      ...settings.pirate.clues.map((clue,i)=>({id:'clue'+(i+1),title:clue.title,type:'geo_quiz',audio:i===0?'audio/pirate/01-opening.wav':'audio/pirate/02-next-bearing.wav',location:'clue'+(i+1),text:i===0?'Ahoy, explorer! Five bearings stand between ye and my lost treasure. Follow the chart and keep a sharp eye on the world around ye.':'Another bearing awaits. Follow the chart to the next approved stop and inspect the landmark.',question:clue.question || 'DEMO QUESTION: Which symbol belongs on a pirate flag?',options:clue.options.length ? clue.options : ['Skull and crossbones','Traffic light','Snowflake'],answer:clue.answer,demoAnswer:clue.answer || 'Skull and crossbones',artifact:'Chart fragment '+(i+1)+' of 5',hints:['Follow your current destination on the map.','Look for details at the approved landmark.','Ask your organizer for help if the landmark has changed.']})),
      {id:'treasure',title:'X marks the spot',type:'geo_scan',audio:'audio/pirate/03-treasure.wav',location:'treasure',token:'BB-TREASURE',text:'Five bearings recovered! Your chart is complete. Follow the final mark and find the captain’s treasure token.',artifact:'Barnacle Beard’s treasure',hints:['Follow the final destination on your chart.','Find the treasure marker at the organizer’s approved spot.','Ask your organizer if the marker is missing.']}
    ]}
  ];
}

