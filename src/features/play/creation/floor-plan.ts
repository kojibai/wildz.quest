export type FloorPlan = Readonly<{
  rooms:number; floors:number; width:number; depth:number;
  material:'timber'|'stone'; storage:boolean; garden:boolean;
}>;

export const starterPlan:FloorPlan={rooms:4,floors:2,width:4.5,depth:5,material:'timber',storage:false,garden:false};

export function roomRows({rooms,floors}:FloorPlan){
  return Array.from({length:floors},(_,i)=>Math.floor(rooms/floors)+Number(i<rooms%floors));
}

// Plain language remains editable and replayable by the existing local grammar.
export function floorPlanPrompt(plan:FloorPlan){
  const {rooms,floors,width,depth,material,storage,garden}=plan;
  return `Build a ${material} home with ${rooms} ${rooms===1?'room':'rooms'} on ${floors} ${floors===1?'floor':'floors'}. Each room is ${width} m wide, ${depth} m deep and 3.2 m tall.${storage?' Add a storage chest.':''}${garden?' Add a garden.':''}`;
}
export const isFloorPlanPrompt=(text:string)=>/^Build a (timber|stone) home with \d{1,2} rooms? on [1-4] floors?\. Each room is \d(?:\.5)? m wide, \d(?:\.5)? m deep and 3\.2 m tall\.( Add a storage chest\.)?( Add a garden\.)?$/.test(text);
