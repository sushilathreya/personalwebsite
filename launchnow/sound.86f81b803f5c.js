// Original UI/submit/prize cues, plus game-specific composites of the user’s Pixabay SFX.
// See assets/sfx/CREDITS.md for sources, licenses and edits.
// One lazily unlocked context; every source has a bounded lifetime and cleanup.
const sampleURLs={
  wind:new URL('./assets/sfx/wind.86f81b803f5c.mp3',import.meta.url),gust:new URL('./assets/sfx/gust.86f81b803f5c.mp3',import.meta.url),
  tension:new URL('./assets/sfx/tension.86f81b803f5c.mp3',import.meta.url),release:new URL('./assets/sfx/release.86f81b803f5c.mp3',import.meta.url),
  whoosh:new URL('./assets/sfx/whoosh.86f81b803f5c.mp3',import.meta.url),landing:new URL('./assets/sfx/landing.86f81b803f5c.mp3',import.meta.url),
  splat:new URL('./assets/sfx/splat.86f81b803f5c.mp3',import.meta.url),oof:new URL('./assets/sfx/oof.86f81b803f5c.mp3',import.meta.url),sputter:new URL('./assets/sfx/sputter.86f81b803f5c.mp3',import.meta.url)
};
async function loadAudioSample(url,context){
  const response=await fetch(url);if(!response.ok)throw new Error('Sound unavailable');
  return context.decodeAudioData(await response.arrayBuffer());
}
export function createSoundEffects({createContext=()=>new (globalThis.AudioContext||globalThis.webkitAudioContext)({latencyHint:'interactive'}),loadSample=loadAudioSample,storage,isVisible=()=>!globalThis.document?.hidden}={}){
  const preference='launcher-sound-muted';
  let muted=false,context,master,noiseBuffer,flight,loading;
  const voices=new Set(),samples=new Map();
  try{storage??=globalThis.localStorage;muted=storage?.getItem(preference)==='true';}catch{}
  function unlock(){
    if(muted||!isVisible())return false;
    try{
      if(!context){
        context=createContext();master=context.createGain();master.gain.value=.55;
        const limiter=context.createDynamicsCompressor();
        limiter.threshold.value=-12;limiter.knee.value=12;limiter.ratio.value=6;
        limiter.attack.value=.003;limiter.release.value=.12;
        master.connect(limiter);limiter.connect(context.destination);
        noiseBuffer=context.createBuffer(1,context.sampleRate*2,context.sampleRate);
        const data=noiseBuffer.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      }
      if(context.state==='suspended')context.resume().catch(()=>{});
      void preload();
      return true;
    }catch{return false;}
  }
  function preload(){
    if(!context)return Promise.resolve();
    return loading??=Promise.allSettled(Object.entries(sampleURLs).map(async([name,url])=>{
      const buffer=await loadSample(url,context);if(buffer)samples.set(name,buffer);
    }));
  }
  function voice(duration,delay=0){
    const start=context.currentTime+delay,bus=context.createGain(),nodes=[],sources=[];
    bus.connect(master);
    let released=false;
    const v={start,bus,nodes,sources,release(fade=.025){
      if(released)return;released=true;
      const now=context.currentTime;
      bus.gain.cancelScheduledValues(now);bus.gain.setValueAtTime(bus.gain.value,now);
      bus.gain.linearRampToValueAtTime(0,now+fade);
      for(const source of sources)try{source.stop(now+fade+.005);}catch{}
    }};
    voices.add(v);
    v.add=(source,...chain)=>{
      sources.push(source);nodes.push(source,...chain);
      let output=source;for(const node of chain){output.connect(node);output=node;}output.connect(bus);
      source.onended=()=>{
        source.disconnect();
        if(sources.every(s=>s===source||s._ended)){
          for(const node of nodes)node.disconnect();bus.disconnect();voices.delete(v);
        }
        source._ended=true;
      };
      source.start(start);source.stop(start+duration);
    };
    return v;
  }
  function envelope(node,start,duration,volume,attack=.008){
    node.gain.setValueAtTime(.0001,start);
    node.gain.exponentialRampToValueAtTime(volume,start+attack);
    node.gain.exponentialRampToValueAtTime(.0001,start+duration);
  }
  function tone(hz,end,duration,volume=.15,{delay=0,type='sine'}={}){
    const v=voice(duration+.02,delay),osc=context.createOscillator(),gain=context.createGain();
    osc.type=type;osc.frequency.setValueAtTime(hz,v.start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20,end),v.start+duration);
    envelope(gain,v.start,duration,volume);v.add(osc,gain);
  }
  function puff(duration,volume,from,to,delay=0){
    const v=voice(duration+.02,delay),source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=noiseBuffer;filter.type='bandpass';filter.Q.value=.7;
    filter.frequency.setValueAtTime(from,v.start);filter.frequency.exponentialRampToValueAtTime(to,v.start+duration);
    envelope(gain,v.start,duration,volume,.025);v.add(source,filter,gain);
  }
  function sample(name,volume,{rate=1,delay=0,loop=false,filterHz=14000}={}){
    const buffer=samples.get(name);if(!buffer)return null;
    const duration=loop?12:buffer.duration/rate;
    const v=voice(duration+.015,delay),source=context.createBufferSource(),gain=context.createGain(),filter=context.createBiquadFilter();
    source.buffer=buffer;source.playbackRate.value=rate;source.loop=loop;
    filter.type='lowpass';filter.frequency.value=filterHz;
    if(loop)gain.gain.setValueAtTime(volume,v.start);
    else{
      gain.gain.setValueAtTime(.0001,v.start);gain.gain.linearRampToValueAtTime(volume,v.start+.012);
      const fade=Math.min(.06,duration/3);gain.gain.setValueAtTime(volume,v.start+Math.max(.012,duration-fade));gain.gain.linearRampToValueAtTime(.0001,v.start+duration);
    }
    v.add(source,filter,gain);return {voice:v,source,gain,filter};
  }
  function play(fn){if(!muted&&context&&isVisible())try{fn();}catch{stopAll();}}
  function stopFlight(){if(flight){flight.voice.release(.06);for(const effect of flight.effects)effect.voice.release(.06);flight=null;}}
  function stopAll(){flight=null;for(const v of voices)v.release();}
  function setMuted(value){
    muted=Boolean(value);if(muted)stopAll();
    try{storage?.setItem(preference,String(muted));}catch{}
    return muted;
  }
  function beginFlight(multiplier,tier,progress){
    const wind=sample('wind',.001,{loop:true,rate:multiplier>=4?.7:1,filterHz:5000});
    if(wind)flight={voice:wind.voice,filter:wind.filter,air:wind.gain};
    else{
      // Quiet fallback if audio files are unavailable, without the old oscillator whistle.
      const v=voice(12),source=context.createBufferSource(),filter=context.createBiquadFilter(),air=context.createGain();
      source.buffer=noiseBuffer;source.loop=true;filter.type='lowpass';filter.frequency.value=1800;air.gain.value=0;v.add(source,filter,air);
      flight={voice:v,filter,air};
    }
    flight.accents=new Set([.08,.34,.66].filter(p=>p<progress-.02));
    flight.effects=[];
  }
  return {
    get muted(){return muted;},unlock,preload,setMuted,stopAll,stopFlight,
    click(){play(()=>{tone(510,720,.065,.13);tone(960,690,.04,.035,{delay:.018});});},
    submit(){play(()=>{tone(392,523,.12,.17,{type:'triangle'});tone(784,880,.14,.10,{delay:.065});});},
    invalid(){play(()=>tone(260,190,.12,.11,{type:'triangle'}));},
    windup(){play(()=>{if(!sample('tension',.28,{rate:1}))tone(155,250,.27,.07,{type:'triangle'});});},
    release(tier=2){play(()=>{if(tier===4){puff(.18,.08,800,280);return;}if(!sample(tier===3?'sputter':'release',tier===3?.32:.48,{rate:tier===3?.85:1.1}))puff(.22,.10,1200,380);});},
    // Follow actual animation progress instead of a prerecorded loop. Muting
    // kills the old voice; unmuting mid-flight picks up at the current position.
    fly(progress,multiplier,tier){play(()=>{
      if(!flight)beginFlight(multiplier,tier,progress);
      const f=flight,p=Math.max(0,Math.min(1,progress)),now=context.currentTime;
      const weak=tier>=3,flutter=weak?.25+.75*Math.max(0,Math.sin(p*60)):multiplier===3?.65+.35*Math.sin(p*95):1;
      const fade= Math.min(1,p*16+.15)*(1-.7*Math.max(0,(p-.85)/.15));
      const power=(tier===4?.28:tier===3?.55:1)*fade*flutter;
      const airVolume=[0,.24,.4,.3,.42,.58][multiplier];
      f.air.gain.setTargetAtTime(airVolume*power,now,.025);
      f.filter.frequency.setTargetAtTime(2200+Math.sin(p*Math.PI)*4200,now,.05);
      for(const threshold of [.08,.34,.66])if(p>=threshold&&!f.accents.has(threshold)){
        f.accents.add(threshold);
        const effect=tier<3?sample(multiplier>=4?'gust':'whoosh',multiplier>=4?.22:.26,{rate:multiplier>=4?.55+multiplier*.06:1+multiplier*.12}):tier===3&&threshold===.34?sample('sputter',.22,{rate:.85}):null;
        if(effect)flight.effects.push(effect);
      }
    });},
    land(tier){stopFlight();play(()=>{
      if(tier===4){sample('oof',.38,{rate:1.45});if(!sample('splat',.45,{rate:.9}))tone(130,42,.24,.22);}
      else if(!sample('landing',.3,{rate:1.1}))tone(160,65,.10,.12);
    });},
    result(tier){play(()=>{
      if(tier===0){
        // A major fanfare, then a bright, sustained trophy chord. Reserved
        // for exact answers so an ordinary good guess cannot sound identical.
        [523.25,659.25,783.99,1046.5].forEach((hz,i)=>{
          tone(hz,hz,.24,.15,{delay:i*.12,type:'triangle'});
          tone(hz*2,hz*2,.29,.035,{delay:i*.12});
        });
        [523.25,659.25,783.99,1046.5].forEach(hz=>tone(hz,hz,.8,.085,{delay:.51}));
        puff(.17,.045,4800,2200,.51);
      }else if(tier===1){[523.25,659.25,783.99].forEach((hz,i)=>tone(hz,hz,.23,.10,{delay:i*.09}));}
      else if(tier===2){tone(440,440,.18,.12);tone(523.25,523.25,.25,.10,{delay:.10});}
      else if(tier===3){tone(330,220,.23,.10,{type:'triangle'});}
      // Total Plop's punchline already happened at impact. Don't stack a jingle.
    });},
    timeout(){play(()=>{tone(330,294,.16,.09);tone(220,165,.27,.08,{delay:.16});});}
  };
}
