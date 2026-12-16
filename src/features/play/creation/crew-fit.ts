import { CREATURE_CREATION_TECHNIQUE_RULE_V1 } from '../creature-capability-identity';
import { constructionProofDigest } from '../wilds-construction-project';
import type { CreationWorker } from './capabilities';
import { CREATION_BEHAVIORS, CREATION_MATERIALS } from './registry';
import type { CreationDefinition } from './types';

export function creationSkillHint(skill: string) {
  const element = Object.entries(CREATURE_CREATION_TECHNIQUE_RULE_V1.affinities).find(([, grant]) => grant === skill)?.[0];
  if (element) return `This design needs a ready ${element} companion with ${skill}.`;
  if (skill === 'masonry') return 'Stonework needs a ready Stone or Ember companion with masonry.';
  if (skill === 'space') return 'This portal needs a skill the crew cannot use yet. Try a design without a portal.';
  return 'This design needs a rested companion who can build.';
}

// Choose before compiling. The compiler and final custody fence still
// independently require the exact techniques of the selected workers.
export function fitCreationCrew(crew: {
  pick(ids: readonly string[]): readonly CreationWorker[];
  specialist(skill: string): CreationWorker | undefined;
}, ids: readonly string[], definition?: CreationDefinition, prior?: CreationDefinition) {
  const workers = crew.pick(ids).filter(worker => worker.ready).slice(0,32);
  const needed = new Set<string>();
  const existing = prior && new Map(prior.nodes.map(node => [node.id,node]));
  for (const node of definition?.nodes ?? []) {
    const previous = existing?.get(node.id);
    if (previous && constructionProofDigest(node) === constructionProofDigest(previous)) continue;
    const material = CREATION_MATERIALS[node.material];
    if (material) needed.add(material.technique);
    for (const behavior of node.behaviors) {
      const law = CREATION_BEHAVIORS[behavior.id];
      if (law) needed.add(law.technique);
    }
  }
  if (!needed.size) needed.add('assembly');
  // Specialists can also assemble. Prefer one helper over filling the crew.
  const skills = [...needed].sort((a,b) => Number(a === 'assembly') - Number(b === 'assembly'));
  for (const skill of skills) {
    if (workers.some(worker => worker.techniques.includes(skill))) continue;
    const next = crew.specialist(skill);
    if (!next?.ready || !next.techniques.includes(skill)) continue;
    if (workers.length === 32) {
      const redundant = workers.findIndex(worker => skills.every(t => !worker.techniques.includes(t)
        || next.techniques.includes(t) || workers.some(other => other !== worker && other.techniques.includes(t))));
      if (redundant < 0) continue;
      workers.splice(redundant,1);
    }
    workers.push(next);
  }
  return workers;
}
