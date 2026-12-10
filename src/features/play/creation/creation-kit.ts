import type { CreationChunk } from './compiler';
import type { CreationDefinition } from './types';
import type { WildsConstructionKind } from '../wilds-world-construction';

export const CREATION_KIT_ROOT = '/models/creation-kit/v1/';
export const CREATION_KIT_MODELS = ['stone-wall', 'timber-deck', 'timber-table', 'wood-axe', 'trail-rifle'] as const;
export type CreationKitModel = typeof CREATION_KIT_MODELS[number];
export const CREATION_KIT_RADIUS = 16;
export const CREATION_KIT_WORLD_LIMIT = 4;
export type CreationKitFit = Readonly<{
  model: CreationKitModel;
  position: [number, number, number];
  size: [number, number, number];
  yaw: number;
}>;

export function constructionKitModel(kind: WildsConstructionKind): CreationKitModel | undefined {
  switch (kind) {
    case 'solid-wall': return 'stone-wall';
    case 'floor': case 'platform': case 'bridge': return 'timber-deck';
    case 'workshop': return 'timber-table';
    default: return undefined;
  }
}

/** Fit art to already compiled solids. A replacement covers one whole page, so
 * it cannot hide adjacent parts, fill a doorway, or change a saved plan. */
export function creationKitFit(definition: CreationDefinition | undefined, chunk: CreationChunk): CreationKitFit | undefined {
  if (!definition) return;
  if (chunk.nodeIds.length === 1 && chunk.solids.length === 1) {
    const node = definition.nodes.find(node => node.id === chunk.nodeIds[0]);
    if (node?.shape.kind !== 'catalog') return;
    const model = constructionKitModel(node.shape.piece as WildsConstructionKind);
    if (!model || node.material !== (model === 'stone-wall' ? 'stone' : 'timber')) return;
    const { center, halfExtents: half, yaw } = chunk.solids[0];
    return { model, position: [center.x, center.y - half.y, center.z], size: [half.x * 2, half.y * 2, half.z * 2], yaw };
  }
  if (definition.nodes.length !== 3 || chunk.nodeIds.length !== 3 || chunk.solids.length !== 3) return;
  const tabletop = definition.nodes.find(node => node.id === 'table');
  if (!tabletop || tabletop.supports.length !== 2 || definition.nodes.some(node => node.shape.kind !== 'box' || node.material !== 'timber' || node.behaviors.length)) return;
  const supportsMatch = tabletop.supports.every(id => {
    const leg = definition.nodes.find(node => node.id === id);
    const offset = leg && leg.pose.position.x - tabletop.pose.position.x;
    return leg && offset !== undefined && leg.parentId === tabletop.parentId && leg.pose.yaw === tabletop.pose.yaw
      && leg.pose.position.z === tabletop.pose.position.z && leg.shape.depth === tabletop.shape.depth
      && Math.abs(Math.abs(offset) + leg.shape.width / 2 - tabletop.shape.width / 2) < .0001;
  });
  if (!supportsMatch) return;
  const surface = chunk.solids.find(solid => solid.id === 'table:body');
  const supports = chunk.solids.filter(solid => tabletop.supports.some(id => solid.id === `${id}:body`));
  if (!surface || supports.length !== 2) return;
  const { center, halfExtents: half, yaw } = surface;
  const base = Math.min(...supports.map(solid => solid.center.y - solid.halfExtents.y));
  if (supports.some(solid => Math.abs(solid.center.y + solid.halfExtents.y - (center.y - half.y)) > .0001 || solid.yaw !== yaw)) return;
  return { model: 'timber-table', position: [center.x, base, center.z], size: [half.x * 2, center.y + half.y - base, half.z * 2], yaw };
}
