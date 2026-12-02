// Original procedural SFX: no samples, downloads or third-party audio licenses.
// One lazily unlocked context; every source has a bounded lifetime and cleanup.
export function createSoundEffects({createContext=()=>new (globalThis.AudioContext||globalThis.webkitAudioContext)({latencyHint:'interactive'}),storage,isVisible=()=>!globalThis.document?.hidden}={}){
  const preference='launcher-sound-muted';
  let muted=false,context,master,noiseBuffer,flight;
  const voices=new Set();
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
      return true;
    }catch{return false;}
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
  function play(fn){if(!muted&&context&&isVisible())try{fn();}catch{stopAll();}}
  function stopFlight(){if(flight){flight.voice.release(.06);flight=null;}}
  function stopAll(){flight=null;for(const v of voices)v.release();}
  function setMuted(value){
    muted=Boolean(value);if(muted)stopAll();
    try{storage?.setItem(preference,String(muted));}catch{}
    return muted;
  }
  function beginFlight(multiplier,tier){
    const v=voice(12),source=context.createBufferSource(),filter=context.createBiquadFilter(),air=context.createGain();
    source.buffer=noiseBuffer;source.loop=true;
    filter.type='bandpass';filter.Q.value=.55;
    air.gain.value=0;v.add(source,filter,air);
    const osc=context.createOscillator(),hum=context.createGain();
    osc.type=multiplier>=4?'triangle':'sine';hum.gain.value=0;v.add(osc,hum);
    flight={voice:v,filter,air,osc,hum,multiplier,tier};
  }
  return {
    get muted(){return muted;},unlock,setMuted,stopAll,stopFlight,
    click(){play(()=>{tone(510,720,.065,.13);tone(960,690,.04,.035,{delay:.018});});},
    submit(){play(()=>{tone(392,523,.12,.17,{type:'triangle'});tone(784,880,.14,.10,{delay:.065});});},
    invalid(){play(()=>tone(260,190,.12,.11,{type:'triangle'}));},
    windup(){play(()=>{tone(155,250,.27,.10,{type:'triangle'});tone(310,430,.23,.035,{delay:.04});});},
    release(){play(()=>{tone(165,740,.11,.18,{type:'triangle'});tone(740,330,.19,.08,{delay:.09});puff(.22,.15,1200,380);});},
    // Follow actual animation progress instead of a prerecorded loop. Muting
    // kills the old voice; unmuting mid-flight picks up at the current position.
    fly(progress,multiplier,tier){play(()=>{
      if(!flight)beginFlight(multiplier,tier);
      const f=flight,p=Math.max(0,Math.min(1,progress)),now=context.currentTime;
      const weak=tier>=3,flutter=weak?.25+.75*Math.max(0,Math.sin(p*60)):multiplier===3?.65+.35*Math.sin(p*95):1;
      const fade= Math.min(1,p*16+.15)*(1-.7*Math.max(0,(p-.85)/.15));
      const power=(tier===4?.28:tier===3?.55:1)*fade*flutter;
      const airVolume=[0,.10,.19,.14,.15,.23][multiplier];
      f.air.gain.setTargetAtTime(airVolume*power,now,.025);
      f.filter.frequency.setTargetAtTime((multiplier===5?650:950)+Math.sin(p*Math.PI)*1300,now,.04);
      const pitch=multiplier>=4?(multiplier===5?74:105)+Math.sin(p*Math.PI)*55:470+Math.sin(p*Math.PI)*290-p*150;
      f.osc.frequency.setTargetAtTime(pitch,now,.035);
      f.hum.gain.setTargetAtTime((multiplier>=4?.13:.025)*power,now,.03);
    });},
    land(tier){stopFlight();play(()=>{
      if(tier===4){tone(130,42,.24,.28);puff(.18,.14,520,110);tone(310,85,.34,.09,{delay:.06,type:'triangle'});}
      else{tone(160,65,.10,.15);puff(.08,.08,800,260);}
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
