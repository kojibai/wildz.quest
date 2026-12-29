// Read only numeric timings and disposable profile assertions for the report.
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const read = name => JSON.parse(readFileSync("output/" + name + ".json", "utf8"));
const lines = name => readFileSync("output/motion/" + name + ".jsonl", "utf8").trim().split("\n").map(row => JSON.parse(row));
function stats(samples) {
  assert.ok(samples.length && samples.every(Number.isFinite));
  const sorted = samples.slice().sort((a,b) => a-b), n = sorted.length;
  const round = number => +number.toFixed(3);
  return {n, median:round((sorted[(n-1)>>1]+sorted[n>>1])/2), p95:round(sorted[Math.ceil(n*.95)-1]),
    mean:round(sorted.reduce((a,b)=>a+b,0)/n), max:round(sorted[n-1])};
}
const rows = [...read("motion/browser-paired"), ...read("motion/browser-keyboard")];
const report = {transforms:read("motion/transforms"), contact:lines("contact"), stance:lines("plant")};
for (const [key, port] of [["before",3272],["after",3271]]) {
  const controls = {}, traversal = {}, opening = {};
  for (const kind of ["mobile","desktop","keyboard"]) {
    const runs = rows.filter(row=>row.label === kind+"-"+port);
    assert.ok(runs.every(row=>row.timed.length===13 && !row.lost));
    const warm = runs.flatMap(row=>row.timed.slice(1));
    const frames = runs.flatMap(row=>row.frames);
    controls[kind] = {positionMs:stats(warm.map(t=>t[0])), redrawMs:stats(warm.map(t=>t[1])),
      firstRedrawMs:stats(runs.map(row=>row.timed[0][1])), frameMs:stats(frames),
      over50:frames.filter(f=>f>50).length,
      warmRedrawMsByRound:runs.map(row=>row.timed.slice(1).map(t=>t[1]))};
  }
  for (const mode of ["flight","swim"]) {
    const runs = ["","-1"].map(suffix=>read("motion/"+mode+"-"+port+suffix));
    assert.ok(runs.every(run=>!run.errors.length && run.responses>0 && run.before!==run.after));
    const frames = runs.flatMap(run=>run.frames);
    traversal[mode] = {frameMs:stats(frames), over50:frames.filter(f=>f>50).length,
      rounds:runs.map(run=>stats(run.frames))};
  }
  const label = process.argv[2] ?? "motion-reopen";
  assert.match(label,/^[a-zA-Z0-9_-]+$/);
  const launches = read("playwright/first-move/"+label+(port===3272?"-base":""));
  for (const mode of ["new","cold","offline"]) {
    const runs = launches.filter(run=>run.mode===mode);
    assert.ok(runs.every(run=>run.before!==run.after && (mode==="new" || run.hasThousand)));
    opening[mode] = {
      controlsMs:stats(runs.map(({t})=>t.world)),
      movementMs:stats(runs.map(({t})=>t.redraw)),
      touchMs:stats(runs.map(({t})=>t.redraw-t.touch)),
      rounds:runs.map(({t})=>({context:t.context, firstLink:t.link, draw:t.draw,
        world:t.world, touch:t.touch, position:t.position, redraw:t.redraw}))
    };
  }
  const cold = launches.filter(run=>run.mode==="cold");
  assert.ok(launches.filter(run=>run.mode==="offline").every((run,i)=>run.worker && run.before===cold[i].after));
  report[key] = {controls,traversal,opening};
}
console.log(JSON.stringify(report,null,2));
