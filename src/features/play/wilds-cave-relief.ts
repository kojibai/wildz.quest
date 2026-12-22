import type { WildsExplorationRow } from "./wilds-exploration-atlas";
import { surveyRadius, surveyed, type CavePoint, type caveFrame } from "./wilds-cave-view";
import { inspectCave, type CaveSurvey } from "./wilds-cave-survey";

// Compile the walk once per chart. Even the longest straight run stays a
// single capsule. All relief, water and rock below are clipped to that walk.
export function caveInk(rows:readonly WildsExplorationRow[],survey:CaveSurvey) {
  const mask=new Path2D(), trail=new Path2D(), rock=new Path2D(), water=new Path2D(), walls=new Path2D();
  for(const {z,ranges} of rows)for(const range of ranges) {
    const start=range.minX+.48,end=range.maxX+.52,y=z+.5;
    trail.moveTo(start,y);trail.lineTo(end,y);
    mask.moveTo(start,y-surveyRadius);
    mask.arc(end,y,surveyRadius,-Math.PI/2,Math.PI/2);
    mask.arc(start,y,surveyRadius,Math.PI/2,1.5*Math.PI);
    mask.closePath();
  }
  const floors=(survey?.floors??[]).slice().sort((a,b)=>a.center.y-b.center.y);
  for(const {center:p,halfExtents:h} of floors)rock.rect(p.x-h.x,p.z-h.z,h.x*2,h.z*2);
  for(const {center:p,halfExtents:h} of survey?.pools??[])water.rect(p.x-h.x,p.z-h.z,h.x*2,h.z*2);
  for(const {center:p,halfExtents:h} of survey?.walls??[]) {
    const x=h.x>=h.z?h.x:0,z=h.z>h.x?h.z:0;
    walls.moveTo(p.x-x,p.z-z);walls.lineTo(p.x+x,p.z+z);
  }
  // A small fixed tile gives the cave stone texture without reading pixels
  // back from the map. It stays anchored to the same rock while panning.
  const tile=document.createElement("canvas");
  tile.width=tile.height=128;
  const grain=tile.getContext("2d")!;
  let seed=14731;
  const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<2100;i++){
    grain.fillStyle=next()<.5?"#06161847":"#fbecbd32";
    grain.fillRect(next()*128,next()*128,1+next()*2,.45+next());
  }
  const stone=grain.createPattern(tile,"repeat");
  stone?.setTransform(new DOMMatrix().scale(.061));
  tile.width=tile.height=0;
  // Spot heights sample the exact same metres as a tap. Limit both the
  // probes and the eventual labels, including on an extended burrow.
  const spots=[];
  for(let i=0;i<floors.length;i+=Math.ceil(floors.length/96)){
    const point=floors[i]!.center;
    const detail=inspectCave(survey,rows,point);
    if(detail)spots.push({point,label:detail.floor.toFixed(1)+" m",wet:detail.depth>.05});
  }
  return {mask,trail,rock,water,walls,floors,stone,spots,door:survey?.door && surveyed(rows,survey.door)?survey.door:undefined,
    exit:survey?.exit && surveyed(rows,survey.exit)?survey.exit:undefined};
}

export function drawCaveRelief(ctx:CanvasRenderingContext2D,ink:ReturnType<typeof caveInk>,
  frame:ReturnType<typeof caveFrame>, player?:CavePoint, pin?:CavePoint) {
  const {width:w,height:h,scale:s,x,z}=frame;
  ctx.clearRect(0,0,w,h);
  ctx.save();
  ctx.translate(w/2,h/2);ctx.scale(s,s);ctx.translate(-x,-z);
  const west=x-w/(2*s),north=z-h/(2*s),east=x+w/(2*s),south=z+h/(2*s);
  const grid=10**Math.floor(Math.log10(120/s));
  const step=grid*s<28?grid*5:grid*s<54?grid*2:grid;
  const gridLines=new Path2D();
  for(let i=Math.ceil(west/step);i<=Math.floor(east/step);i++){
    gridLines.moveTo(i*step,north);gridLines.lineTo(i*step,south);
  }
  for(let j=Math.ceil(north/step);j<=Math.floor(south/step);j++){
    gridLines.moveTo(west,j*step);gridLines.lineTo(east,j*step);
  }
  function stroke(path:Path2D,color:string,width:number){
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke(path);
  }
  stroke(gridLines,"#96cebc13",1/s);
  ctx.lineCap="round";
  ctx.save();
  ctx.clip(ink.mask);
  if(ink.floors.length)ctx.clip(ink.rock);
  ctx.fillStyle="#23504a";ctx.fill(ink.mask);
  const low=ink.floors[0]?.center.y??0,high=ink.floors.at(-1)?.center.y??0;
  for(const {center:p,halfExtents:r} of ink.floors) {
    if(p.x+r.x<west||p.x-r.x>east||p.z+r.z<north||p.z-r.z>south)continue;
    const t=(p.y-low)/Math.max(1,high-low);
    const g=ctx.createLinearGradient(p.x-r.x,p.z-r.z,p.x+r.x,p.z+r.z);
    g.addColorStop(0,`hsl(${165-118*t} 26% ${34+23*t}%)`);
    g.addColorStop(1,`hsl(${177-88*t} 36% ${19+18*t}%)`);
    ctx.fillStyle=g;ctx.fillRect(p.x-r.x,p.z-r.z,r.x*2,r.z*2);
  }
  if(ink.stone){ctx.fillStyle=ink.stone;ctx.fillRect(west,north,east-west,south-north);}
  // One surface across overlapping pools. Stroking each rectangular volume
  // separately would draw lines beneath the water at every chamber join.
  const pool=ctx.createLinearGradient(x-w/s,z-h/s,x+w/s,z+h/s);
  pool.addColorStop(0,"#45bfcd");pool.addColorStop(.46,"#106e95");pool.addColorStop(1,"#10475a");
  ctx.fillStyle=pool;ctx.fill(ink.water);
  stroke(gridLines,"#d1fff01c",1/s);
  stroke(ink.trail,"#07191f62",6.42);
  stroke(ink.trail,"#07191f39",5.88);
  stroke(ink.trail,"#a0edd723",5.45);
  stroke(ink.trail,"#adf2d615",4.3);
  stroke(ink.walls,"#12121388",2.05);
  stroke(ink.walls,"#684c38",1.22);
  stroke(ink.walls,"#bd9b63",.74);
  stroke(ink.walls,"#ffda8b",.22+1/s);
  ctx.restore();
  // An imported walk can outlive a local excavation. Its recorded track
  // remains visible even if this explorer has no floor plan for that dig.
  stroke(ink.trail,"#8dfbd516",Math.max(2.7,3/s));
  stroke(ink.trail,ink.floors.length ? "#beffdd22" : "#beffdd9c",Math.max(1.7,2/s));
  ctx.restore();
  ctx.save();
  const placed:CavePoint[]=[];
  for(const point of [ink.door,ink.exit,player,pin])if(point)placed.push(point);
  ctx.font="600 11px system-ui";ctx.textAlign="center";ctx.lineJoin="round";
  for(const {point,label,wet} of ink.spots) {
    const px=w/2+(point.x-x)*s,py=h/2+(point.z-z)*s;
    if(px<34 || px>w-34 || py<32 || py>h-40)continue;
    if(placed.some(p=>Math.abs(p.x-point.x)*s<90 && Math.abs(p.z-point.z)*s<84))continue;
    ctx.strokeStyle="#081b1dbb";ctx.lineWidth=3;ctx.strokeText(label,px,py+4);
    ctx.fillStyle=wet?"#bffaff":"#fff5cd";ctx.fillText(label,px,py+4);
    placed.push(point);
    if(placed.length>=10)break;
  }
  ctx.restore();
  function marker(point:CavePoint|undefined,kind:"door"|"you"|"pin"){
    if(!point)return;
    const px=w/2+(point.x-x)*s,py=h/2+(point.z-z)*s;
    ctx.save();
    ctx.translate(px,py);
    const color=kind==="door"?"#ffdf91":kind==="you"?"#a5ffdc":"#fff3cf";
    ctx.fillStyle="#081e22";ctx.strokeStyle=color;ctx.lineWidth=2;
    ctx.beginPath();
    if(kind==="door"){
      ctx.rotate(Math.PI/4);ctx.rect(-6,-6,12,12);
    } else ctx.arc(0,0,kind==="you"?9:6,0,Math.PI*2);
    ctx.fill();ctx.stroke();
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,kind==="you"?5:2.5,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  marker(ink.door,"door");marker(ink.exit,"door");marker(player,"you");marker(pin,"pin");
  ctx.save();
  ctx.fillStyle="#c4e8dc";ctx.font="600 11px system-ui";ctx.textAlign="center";
  ctx.fillText("N",22,19);ctx.beginPath();ctx.moveTo(22,23);ctx.lineTo(27,37);ctx.lineTo(22,34);ctx.lineTo(17,37);ctx.fill();
  ctx.textAlign="left";ctx.fillText(Number(step.toPrecision(3))+" m",15,h-22);
  ctx.strokeStyle="#bde9d9";ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(15,h-17);ctx.lineTo(15,h-13);
  ctx.lineTo(15+step*s,h-13);ctx.lineTo(15+step*s,h-17);ctx.stroke();ctx.restore();
}
