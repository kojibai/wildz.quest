import type { SongMemory } from "./wildz-radio";

// A tab has one audible world. No samples, subscribers or timers while off.
type Signal={
  scope:string;
  memory:()=>SongMemory|undefined;
  duck:(speaking:boolean)=>void;
  pulse:(delta:number)=>number;
};
let active:Signal|undefined;
let voices=0;

export function connectRadio(signal:Signal) {
  active=signal;
  signal.duck(voices>0);
  return ()=>{if(active===signal)active=undefined;};
}
export function heardAtShutter(scope:string) {
  return active?.scope===scope ? active.memory() : undefined;
}
export function companionSpeaking(start:boolean) {
  const before=voices;
  voices=Math.max(0,voices+(start?1:-1));
  if(!!before!==!!voices)active?.duck(voices>0);
}
export function radioPulse(delta:number) {
  return active?.pulse(delta)??0;
}

// Reuse the drift pass, sample only bass energy, smooth between readings.
// A quiet passage settles naturally. No beat grid or new animation loop.
export function bassEnvelope(analyser:AnalyserNode) {
  analyser.fftSize=1024;
  analyser.smoothingTimeConstant=.45;
  analyser.maxDecibels=-10;
  const bins=new Uint8Array(6);
  let elapsed=0,target=0,level=0;
  return (delta:number)=>{
    elapsed+=delta;
    if(elapsed>=.08) {
      elapsed=0;
      analyser.getByteFrequencyData(bins);
      target=((bins[1]!+bins[2]!+bins[3]!+bins[4]!)/1020)**3;
    }
    level+=(target-level)*(1-Math.exp(-delta*(target>level?14:5)));
    return level;
  };
}
