import {tierDistance,maximumRunDistance} from './game.86f81b803f5c.js';

// Explicit design assumptions, not measured player performance. Columns are
// exact / very close / decent / off target / plop; rows are question difficulty.
export const accuracyAssumptions=[
  [.25,.30,.25,.15,.05],
  [.18,.25,.30,.20,.07],
  [.10,.20,.30,.25,.15],
  [.05,.15,.25,.30,.25],
  [.02,.08,.20,.30,.40]
];
export function normalCdf(z){
  if(z===0)return .5;
  const x=Math.abs(z),t=1/(1+.2316419*x);
  const tail=Math.exp(-x*x/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return z>0?1-tail:tail;
}
export function comparisonModel(questions){
  const moments=questions.map((q,i)=>{
    const values=accuracyAssumptions[i].map((p,tier)=>({p,value:tierDistance(q,tier)}));
    const mean=values.reduce((n,v)=>n+v.p*v.value,0);
    return {mean,variance:values.reduce((n,v)=>n+v.p*(v.value-mean)**2,0)};
  });
  const plans=[];
  function distribute(prefix,left){
    if(prefix.length===4){plans.push([...prefix,left]);return;}
    for(let n=0;n<=left;n++)distribute([...prefix,n],left-n);
  }
  distribute([],4);
  let mean=0,secondMoment=0;
  for(const plan of plans){
    const expected=moments.reduce((n,m,i)=>n+(plan[i]+1)*m.mean,0);
    const variance=moments.reduce((n,m,i)=>n+(plan[i]+1)**2*m.variance,0);
    mean+=expected/plans.length;secondMoment+=(variance+expected**2)/plans.length;
  }
  // A normal model has the same mean and median. The center and spread below
  // are derived from the assumed accuracy mix and all 70 equally likely plans.
  return {median:mean,spread:Math.sqrt(Math.max(1,secondMoment-mean**2)),max:maximumRunDistance(questions,'pre-boost'),estimated:true};
}
export function modeledPercentile(distance,model){
  const value=Math.max(0,Math.min(model.max,distance));
  const lo=normalCdf(-model.median/model.spread),hi=normalCdf((model.max-model.median)/model.spread);
  return Math.max(0,Math.min(100,(normalCdf((value-model.median)/model.spread)-lo)/(hi-lo)*100));
}
export function bellCurveGeometry(distance,model){
  const left=16,right=304,base=115,height=80;
  const x=value=>left+Math.max(0,Math.min(model.max,value))/model.max*(right-left);
  const y=value=>base-height*Math.exp(-.5*((value-model.median)/model.spread)**2);
  const samples=Array.from({length:81},(_,i)=>{const value=i*model.max/80;return [x(value),y(value)];});
  const path=samples.map(([xx,yy],i)=>`${i?'L':'M'}${xx.toFixed(2)} ${yy.toFixed(2)}`).join(' ');
  return {path,area:`${path} L${right} ${base} H${left} Z`,markerX:x(distance),markerY:y(distance),medianX:x(model.median),base};
}
