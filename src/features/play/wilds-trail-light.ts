import { carryWorldPoint, worldDistance, type WorldPoint } from "./wilds-world-frame";
import type { PlayState } from "./game-state";

// A trail fire is local to this outing. It never creates an inventory lot,
// authorizes a purchase or writes a structure to the shared world.
type Point = WorldPoint & { y:number };
export type Bonfire = Readonly<Point & { until:number }>;
export type TrailLight = Readonly<{
  fire: Bonfire | null;
  frameFire?: boolean;
  hand: "torch" | "flashlight" | null;
}>;
export type CampKit = Readonly<{
  kindling:boolean; fire:Bonfire|null; torchUntil:number; flashlight:boolean;
}>;
export const emptyCamp:CampKit = {kindling:false,fire:null,torchUntil:0,flashlight:false};
export const earnedFlashlight = (state:Pick<PlayState,"achievements"|"completedMissionIds">) =>
  state.achievements.includes("first-light") || state.completedMissionIds.includes("living-expedition:1");

export type TrailConditions = Readonly<{
  now:number; position:Point; outdoors:boolean; grounded:boolean; wet:boolean;
  handsFree:boolean; earned:boolean;
}>;

export function trailStatus(kit:CampKit, c:TrailConditions) {
  const fire = kit.fire && c.now < kit.fire.until ? kit.fire : null;
  const near = !!fire && c.outdoors && c.grounded &&
    Math.abs(fire.y-c.position.y)<1 && worldDistance(fire,c.position)<=2.25;
  const dry = c.outdoors && c.grounded && !c.wet;
  const torch = !c.wet && c.now < kit.torchUntil;
  const flashlight = kit.flashlight && c.earned;
  const hand = !c.handsFree ? null : torch ? "torch" : flashlight ? "flashlight" : null;
  return {fire,near,dry,torch,flashlight,hand} as const;
}

export type CampAction = "gather"|"build"|"light"|"douse"|"stow"|"equip";
export function applyCampAction(kit:CampKit, c:TrailConditions, action:CampAction, site?:Point):CampKit {
  const {fire,near,dry} = trailStatus(kit,c);
  if(action==="stow") return {...kit,torchUntil:0,flashlight:false};
  if(action==="douse") return near ? {...kit,fire:null} : kit;
  if(!c.handsFree || c.now<=0) return kit;
  if(action==="equip") return c.earned ? {...kit,torchUntil:0,flashlight:true} : kit;
  if(!dry) return kit;
  if(action==="gather") return {...kit,kindling:true};
  if(action==="build" && site && !fire && kit.kindling &&
     Math.abs(site.y-c.position.y)<1 && worldDistance(site,c.position)<=2.25)
    return {...kit,kindling:false,fire:{...site,until:c.now+120_000_000}};
  if(action==="light" && near) return {...kit,flashlight:false,torchUntil:c.now+48_000_000};
  return kit;
}

// Probe only on the explicit build action. Reject water, ledges, obstructions
// and steep ground around the whole fire ring before using the kindling.
export function findFireSite(origin:Point, forward:{x:number;z:number},
  ground:(x:number,z:number)=>number|null, clear:(p:Point,height:number)=>boolean) {
  for(const angle of [0,.8,-.8,1.6,-1.6,Math.PI]){
    const dx=forward.x*Math.cos(angle)-forward.z*Math.sin(angle);
    const dz=forward.z*Math.cos(angle)+forward.x*Math.sin(angle);
    const x=origin.x+dx*1.45,z=origin.z+dz*1.45;
    const y=ground(x,z);
    if(y===null || !Number.isFinite(y) || Math.abs(origin.y-y)>.55) continue;
    const point={x,y,z};
    if(!clear(point,1.5)) continue;
    if([[.38,0],[-.38,0],[0,.38],[0,-.38]].every(([a,b])=>{
      const h=ground(x+a!,z+b!);
      return h!==null && Math.abs(h-y)<.14 && clear({x:x+a!,y:h,z:z+b!},1.3);
    })) return {...carryWorldPoint(origin,point), y};
  }
}
