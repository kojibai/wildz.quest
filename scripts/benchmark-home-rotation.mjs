// Run after pnpm test. Both paths start at the same playable snapshot.
// Time ordering and selection only, separately for cold and repeated visits.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { createWildsHomeRotation } from "../.test-build/src/features/play/wilds-home-rotation.js";

const cards = Array.from({ length: 20000 }, (_, i) => ({
  id: "wilds:" + Math.imul(i + 1, 2654435761).toString(16),
  manifest: { name: String(i) }
}));
const owned = cards.map(c => c.id);
const steps = Array.from({ length: 16 }, (_, i) => ({
  day: 20300 + i, away: [cards[i].id, cards[100-i].id, cards[15433].id]
}));
function previous({ day, away }) {
  const present = new Set(owned), excluded = new Set(away);
  const eligible = [...new Map(cards.filter(c => present.has(c.id) && !excluded.has(c.id))
    .map(c => [c.id,c])).values()].sort((a,b) => a.id.localeCompare(b.id));
  const companions = cards.map(card => ({id:card.id, name:card.manifest.name, card}));
  const guests = [...new Map(companions.map(c => [c.id,c])).values()]
    .sort((a,b) => a.id.localeCompare(b.id)).filter(c => c.id !== away[0]);
  return [eligible[day%eligible.length], eligible[(day+1)%eligible.length], guests[day%guests.length].card];
}
function snapshot() {
  const rotation = createWildsHomeRotation(cards);
  return ({day,away}) => [...rotation.guests(day,away),rotation.companion(day,away[0])];
}
const current = snapshot();
for (const step of steps) {
  const before = previous(step);
  current(step).forEach((card,index) => assert.equal(card,before[index]));
}
function median(label,read,repeats) {
  const samples = [];
  for (let i=0;i<9;i++) {
    const start = performance.now();
    for(let j=0;j<repeats;j++) read(steps[(i+j)%steps.length]);
    samples.push((performance.now()-start)/repeats);
  }
  console.log(label, samples.sort((a,b) => a-b)[4].toFixed(5),"ms per porch + mission selection");
}
median("Previous", previous, 2);
median("First use", step => snapshot()(step), 2);
median("Repeat", current, 5000);
