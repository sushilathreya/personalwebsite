import {routeMilestones} from './game.59833ed64f24.js';
const outfits=['parka','jacket','tshirt','sunhat','beach'];
const moods=['freezing','chilly','content','happy','delighted'];
export function characterAppearance(metres,{plop=false}={}){
  const region=Math.max(0,routeMilestones.findLastIndex(stop=>metres>=stop.metres));
  return {region,location:routeMilestones[region].name,outfit:outfits[region],mood:plop?'sad':moods[region],shivering:region<2,happiness:region};
}
