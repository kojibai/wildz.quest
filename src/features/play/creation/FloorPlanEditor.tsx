'use client';
import { ArrowLeft, Check, Minus, Plus, Scan } from 'lucide-react';
import { floorPlanPrompt, roomRows, type FloorPlan } from './floor-plan';
import styles from './creation.module.css';

function Step({label,value,min,max,step=1,onChange}:{
  label:string;value:number;min:number;max:number;step?:number;onChange:(value:number)=>void;
}){
  return <div className={styles.planStep}>
    <button type="button" aria-label={'Decrease '+label} disabled={value<=min} onClick={()=>onChange(value-step)}><Minus size={15}/></button>
    <span>{label}<strong>{value}{step<1?' m':''}</strong></span>
    <button type="button" aria-label={'Increase '+label} disabled={value>=max} onClick={()=>onChange(value+step)}><Plus size={15}/></button>
  </div>;
}

export function FloorPlanEditor({plan,update,back,preview,ready}:{
  plan:FloorPlan;update:(plan:FloorPlan)=>void;back:()=>void;preview:(prompt:string)=>void;ready:boolean;
}){
  const rows=roomRows(plan);
  const columns=rows[0]!;
  const tooWide=columns*plan.width+(plan.garden?2.8:0)>128;
  const cell=Math.min(38,280/columns);
  return <div className={styles.planEditor}>
    <div className={styles.planScroll}>
      <button type="button" className={styles.planBack} onClick={back}><ArrowLeft size={16}/> Back to draft</button>
      <div className={styles.elevation}>
        <div><strong>Front elevation</strong><span>{columns*plan.width} m wide · {(plan.floors*3.2).toFixed(1)} m tall</span></div>
        <svg viewBox="0 0 300 90" role="img" aria-label={rows.join(', ')+' rooms per floor from ground up'}>
          <path d="M5 83H295" stroke="#d8c586"/>
          {rows.map((count,level)=>Array.from({length:count},(_,i)=>
            <g key={level+'-'+i} transform={`translate(${150-columns*cell/2+i*cell} ${83-(level+1)*19})`}>
              <rect width={cell-1} height="18" fill={plan.material==='timber'?'#af764d':'#768e8b'} fillOpacity=".55" stroke="#e4d9ab" strokeWidth=".8"/>
              <rect x={cell*.36} y="6" width={cell*.26} height="12" fill="#112f29" stroke="#f1d995" strokeWidth=".6"/>
              <path d={`M0 2H${cell-1}`} stroke="#d6d9b3" strokeWidth=".6"/>
            </g>))}
        </svg>
        <small>{plan.rooms*plan.width*plan.depth} m² of rooms · Bed{plan.floors>1?' · Stairs':''}{plan.rooms>1?' · Galleries':''}</small>
      </div>
      <div className={styles.planGrid}>
        <Step label="Rooms" value={plan.rooms} min={plan.floors} max={24} onChange={rooms=>update({...plan,rooms})}/>
        <Step label="Floors" value={plan.floors} min={1} max={4} onChange={floors=>update({...plan,floors,rooms:Math.max(floors,plan.rooms)})}/>
        <Step label="Room width" value={plan.width} min={4} max={8} step={.5} onChange={width=>update({...plan,width})}/>
        <Step label="Depth" value={plan.depth} min={4} max={9} step={.5} onChange={depth=>update({...plan,depth})}/>
        {(['timber','stone'] as const).map(material=><button key={material} type="button" aria-pressed={plan.material===material} onClick={()=>update({...plan,material})}>
          {plan.material===material&&<Check size={14}/>}{material==='timber'?'Timber':'Stone'}</button>)}
        {(['storage','garden'] as const).map(key=><button key={key} type="button" aria-pressed={plan[key]} onClick={()=>update({...plan,[key]:!plan[key]})}>
          {plan[key]?<Check size={14}/>:<Plus size={14}/>}{key==='storage'?'Chest':'Garden'}</button>)}
      </div>
    </div>
    <button className={styles.planPreview} type="button" disabled={!ready||tooWide} onClick={()=>preview(floorPlanPrompt(plan))}>
      <Scan size={17}/>{tooWide?'Narrow the rooms or add a floor':ready?'Preview & check materials':'Choose a crew first'}
    </button>
  </div>;
}
