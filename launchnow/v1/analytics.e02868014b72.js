const PREFIX='laaunch-analytics-';
const EVENTS={
  game_opened:['device_type','referrer_host'],
  boost_allocation_changed:['question_number','previous_multiplier','multiplier','allocation'],
  boosts_randomised:['previous_allocation','allocation'],
  game_started:['allocation','attempt_number'],
  game_resumed:['answered_count','allocation','legacy_run'],
  question_shown:['question_id','question_number','difficulty','max_distance_m','multiplier','remaining_ms'],
  answer_submitted:['question_id','question_number','difficulty','guess','correct_answer','signed_error','absolute_error','response_time_ms','multiplier','tier','tier_name','base_distance_m','boost_distance_m','distance_m','cumulative_distance_m'],
  question_timed_out:['question_id','question_number','difficulty','guess','correct_answer','response_time_ms','multiplier','distance_m','cumulative_distance_m'],
  answer_rejected:['question_id','question_number','reason'],
  landing_completed:['question_id','question_number','multiplier','distance_m','cumulative_distance_m','flight_duration_ms','location'],
  results_viewed:['distance_m','base_distance_m','boost_distance_m','allocation','run_duration_ms','timeout_count','exact_count','location','legacy_run'],
  result_copied:['distance_m'],
  result_copy_failed:[],
  replay_requested:[],
  game_left:['phase','answered_count','distance_m'],
  game_visibility_changed:['visible','phase','answered_count'],
  rules_opened:[],
  sound_toggled:['muted'],
  game_error:['error_category','phase'],
};
const CONTEXT=['run_id','puzzle_id','question_set_version','play_date','variant','device_type'];
const browserStorage=()=>{try{return globalThis.localStorage;}catch{return undefined;}};
const safeValue=value=>value===null||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value))||(typeof value==='string'&&value.length<=160)||(Array.isArray(value)&&value.length<=5&&value.every(n=>Number.isInteger(n)&&n>=0&&n<=5));
export function puzzleDate(time=Date.now()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));
}
export function newAnalyticsRun({version,dailyPuzzleId,variant,now=Date.now(),id=crypto.randomUUID()}){
  return {run_id:id,puzzle_id:dailyPuzzleId||`testing-${version}`,question_set_version:version,play_date:puzzleDate(now),variant,started_at:now,shown:[],completed:false};
}
export function answerProperties(q,result,index,{responseTime,cumulativeDistance}){
  const common={question_id:q.id,question_number:index+1,difficulty:q.difficultyLabel||'mixed',guess:result.timedOut?null:result.guess,correct_answer:q.answer,response_time_ms:responseTime,multiplier:result.multiplier,distance_m:result.meters,cumulative_distance_m:cumulativeDistance};
  return result.timedOut?common:{...common,signed_error:result.guess-q.answer,absolute_error:Math.abs(result.guess-q.answer),tier:result.tier,tier_name:result.name,base_distance_m:result.baseMetres,boost_distance_m:result.meters-result.baseMetres};
}

// Explicit events via PostHog's public capture API. No autocapture, SDK profiles,
// cookies, DOM recording, console/network capture, or raw input collection.
export function createAnalytics({config,hostname=globalThis.location?.hostname,storage=browserStorage(),send=globalThis.fetch?.bind(globalThis),uuid=()=>crypto.randomUUID(),now=Date.now,respectPrivacy=globalThis.navigator?.doNotTrack==='1'||globalThis.navigator?.globalPrivacyControl===true}={}){
  const get=key=>{try{return storage?.getItem(PREFIX+key);}catch{return null;}};
  const put=(key,value)=>{try{storage?.setItem(PREFIX+key,value);}catch{}};
  const remove=key=>{try{storage?.removeItem(PREFIX+key);}catch{}};
  const eligible=Boolean(config?.projectToken&&config.allowedHosts?.includes(hostname)&&send);
  let optedOut=get('opt-out')==='true'||respectPrivacy;
  let distinctId=null,context={},queue=[],flushing=false,retry;
  try{queue=JSON.parse(get('queue')||'[]');if(!Array.isArray(queue))queue=[];queue=queue.filter(e=>e&&typeof e.uuid==='string'&&Object.hasOwn(EVENTS,e.event)).slice(-100);}catch{queue=[];}
  if(optedOut){queue=[];remove('queue');remove('browser-id');}
  const persist=()=>put('queue',JSON.stringify(queue));
  const enabled=()=>eligible&&!optedOut;
  const emit=async()=>{
    if(!enabled()||flushing||!queue.length)return;
    flushing=true;
    const batch=queue.slice(0,20);
    let delivered=false;
    try{
      const response=await send(`${config.apiHost}/batch/`,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,body:JSON.stringify({api_key:config.projectToken,historical_migration:false,batch})});
      if(!response.ok)throw Error('Capture rejected');
      const ids=new Set(batch.map(e=>e.uuid));queue=queue.filter(e=>!ids.has(e.uuid));persist();delivered=true;
    }catch{/* Keep the same UUIDs on retry; analytics must never block play. */}
    finally{flushing=false;if(enabled()&&queue.length){retry=setTimeout(emit,delivered?0:10000);retry.unref?.();}}
  };
  return {
    get enabled(){return enabled();},
    get optedOut(){return optedOut;},
    setContext(value){context=Object.fromEntries(CONTEXT.filter(k=>safeValue(value?.[k])&&value[k]!==undefined).map(k=>[k,value[k]]));},
    capture(event,properties={}){
      if(!enabled()||!Object.hasOwn(EVENTS,event))return false;
      try{
        distinctId ||= get('browser-id')||uuid();put('browser-id',distinctId);
        const allowed=Object.fromEntries(EVENTS[event].filter(k=>properties[k]!==undefined&&safeValue(properties[k])).map(k=>[k,properties[k]]));
        queue.push({uuid:uuid(),distinct_id:distinctId,event,timestamp:new Date(now()).toISOString(),properties:{...context,...allowed,environment:config.environment,schema_version:1,$process_person_profile:false,$geoip_disable:true,$ip:'0.0.0.0'}});
        queue=queue.slice(-100);persist();clearTimeout(retry);void emit();return true;
      }catch{return false;}
    },
    flush(){clearTimeout(retry);return emit();},
    setEnabled(value){
      optedOut=!value||respectPrivacy;put('opt-out',String(optedOut));
      if(optedOut){queue=[];distinctId=null;clearTimeout(retry);remove('queue');remove('browser-id');}
      return enabled();
    },
    attempt(version){
      const key=`attempt-${version}`;const count=Math.max(0,Number(get(key))||0)+1;put(key,String(count));return count;
    },
  };
}
