"use client";

import { useEffect, useRef, useState } from "react";
import study from "../../../public/releases/v14/study.json";
import type { Sheet } from "./studio.worker";
import css from "./worldmakers.module.css";

type Part = typeof study.designs[number]["parts"][number];
const describe = (part: Part) => part.label.replace(/:body$/, "").replace(/[-:]/g, " ");
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const colors = {
  timber: ["#ffda96", "#c8874d", "#975731"],
  stone: ["#ebf2e0", "#91bdb8", "#517e81"],
  chosen: ["#daff98", "#93ef87", "#4eb790"]
};

// Orthographic view of the two measured designs, in local millimetres.
// Only axis-aligned components occur here. Sort along separating planes
// so the faces nearest the reader cover the ones behind them.
function order(parts: Part[]) {
  const remaining = [...parts];
  const sorted: Part[] = [];
  function behind(a: Part, b: Part) {
    let separated = false;
    for (const axis of [0, 1, 2]) {
      const gap = (a.center[axis] - b.center[axis]) * (axis === 2 ? -1 : 1);
      const span = (a.size[axis] + b.size[axis]) / 2;
      if (gap >= span) return false;
      if (gap <= -span) separated = true;
    }
    return separated;
  }
  while (remaining.length) {
    const index = remaining.findIndex(p => !remaining.some(q => behind(q, p)));
    sorted.push(...remaining.splice(Math.max(0, index), 1));
  }
  return sorted;
}

const ordered = study.designs.map(d => order(d.parts));
const project = (x: number, y: number, z: number) => [0.866*x + 0.5*z, 0.25*x - 0.866*y - 0.433*z];
function Block({ part, chosen, lift, select }: { part: Part; chosen: boolean; lift: number; select: () => void }) {
  const [x,y,z] = part.center;
  const [w,h,d] = part.size.map(n => n/2);
  const [cx,cy] = project(x,y + (part.label.includes("roof") ? lift : 0),z);
  const [top,front,side] = colors[chosen ? "chosen" : part.material === "timber" ? "timber" : "stone"];
  const points = (face: number[][]) => face.map(([a,b,c]) => project(a*w,b*h,c*d).join(",")).join(" ");
  return <g transform={`translate(${cx} ${cy})`} onClick={select} style={{cursor:"pointer"}}>
    <title>{part.id + " · " + describe(part)}</title>
    {part.shape === "ellipsoid" ? <ellipse rx={w} ry={h+d/2} fill={top}/> : <>
      <polygon fill={side} points={points([[1,1,1],[1,-1,1],[1,-1,-1],[1,1,-1]])}/>
      <polygon fill={front} points={points([[-1,1,-1],[1,1,-1],[1,-1,-1],[-1,-1,-1]])}/>
      <polygon fill={top} points={points([[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]])}/>
    </>}
  </g>;
}

export function Workshop() {
  const [which, setWhich] = useState(0);
  const [lift, setLift] = useState(1750);
  const [partId, setPart] = useState("P0017");
  const model = study.designs[which];
  const part = model.parts.find(p => p.id === partId) ?? model.parts[0];
  const faces = model.contacts.filter(c => c.a === part.id || c.b === part.id);
  return <div className={css.workshop}>
    <div className={css.drawing}>
      <div className={css.switches}>{["Stone cabin", "Timber pavilion"].map((name, i) =>
        <button key={name} aria-pressed={i === which} onClick={() => { setWhich(i); setPart(i ? "P0019" : "P0017"); }}>{name}</button>)}</div>
      <svg viewBox={which ? "-5100 -6800 10200 9100" : "-6900 -6800 11100 10300"} role="img" aria-label={model.name + " assembly with a movable roof"}>
        <g stroke="#a3e6cd" strokeWidth="10" opacity=".23" fill="none">
          {[-3000,3000].flatMap(x => [-2500,2500].map(z => {
            const [a,b] = project(x,3000,z);
            return <path key={x+"-"+z} d={`M${a} ${b}v${-lift*.866}`} strokeDasharray="65 55"/>;
          }))}
        </g>
        <g stroke="#0b302c" strokeWidth="13" strokeLinejoin="round">
          {ordered[which].map(p => <Block key={p.id} part={p} chosen={part.id === p.id} lift={lift} select={() => setPart(p.id)} />)}
        </g>
      </svg>
      <label>Roof lift <input type="range" min="0" max="2250" step="25" value={lift} onChange={e => setLift(Number(e.target.value))} />
        <output>{number.format(lift)} mm</output></label>
    </div>
    <div className={css.spec}>
      <p className={css.eyebrow}>Design 0{which+1} &nbsp; / &nbsp; {model.components} parts</p>
      <blockquote>“{model.prompt}”</blockquote>
      <label>Inspect a part
        <select value={part.id} onChange={e => setPart(e.target.value)}>
          {model.parts.map(p => <option key={p.id} value={p.id}>{p.id} · {describe(p)}</option>)}
        </select>
      </label>
      <p className={css.measure}>{[part.size[0],part.size[2],part.size[1]].map(v=>number.format(v)).join(" × ")} mm</p>
      <p className={css.note}>Width × depth × height · {part.material}</p>
      {model.withoutFlatContactBelow.includes(part.id) && <p>No flat contact detected below this part.</p>}
      <div className={css.faces} aria-label="Measured face contacts">
        {faces.map(c => {
          const first = c.a === part.id;
          const id = first ? c.b : c.a;
          return <button key={c.a+c.b} onClick={()=>setPart(id)}>
            <span>{first ? c.faceA : c.faceB} → {id} · {first ? c.faceB : c.faceA}</span>
            <b>{number.format(c.areaMm2)} mm²</b>
          </button>;
        })}
        {!faces.length && <p>No measured flat face contacts.</p>}
      </div>
      <a href={"/releases/v14/"+model.filename} download>Download {model.name} workshop ZIP ↓</a>
    </div>
  </div>;
}

export function DraftLab() {
  const [prompt,setPrompt] = useState(study.designs[0].prompt);
  const [result,setResult] = useState<Sheet>();
  const [busy,setBusy] = useState(false);
  const active = useRef<Worker | null>(null);
  useEffect(() => () => active.current?.terminate(), []);
  function run() {
    if (busy) return;
    setBusy(true);
    setResult(undefined);
    function finish(value: Sheet) {
      active.current?.terminate();
      active.current = null;
      setBusy(false);
      setResult(value);
    }
    const fail = () => finish({ error: "The planner could not open. Reload the page or try the workshop files above." });
    try {
      const worker = new Worker(new URL("./studio.worker.ts",import.meta.url), {type:"module"});
      active.current = worker;
      worker.onmessage = ({data}: MessageEvent<Sheet>) => finish(data);
      worker.onerror = fail;
      worker.postMessage(prompt);
    } catch { fail(); }
  }
  return <div className={css.lab}>
    <div className={css.switches}>{["Cabin","Pavilion","Dining set"].map((name,i) => <button key={name} disabled={busy}
      onClick={()=>{setPrompt(study.designs[i]?.prompt ?? "A timber table with two matching benches");setResult(undefined);}}>{name}</button>)}</div>
    <label>Describe your design
      <textarea rows={3} maxLength={450} value={prompt} disabled={busy} onChange={e=>{setPrompt(e.target.value);setResult(undefined);}}/>
    </label>
    <button className={css.play} disabled={busy || !prompt.trim()} onClick={run}>{busy?"Measuring…":"Generate plan"} <span aria-hidden>↗</span></button>
    <p role="status">{result && ("error" in result ? result.error : `${result.parts} parts · ${result.contacts} flat contacts · ${result.complete ? "Scan complete" : "Partial scan"}`)}</p>
    {result && "html" in result && <iframe sandbox="" title="Generated design review" srcDoc={result.html} />}
  </div>;
}
