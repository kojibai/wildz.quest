import { creationClimbSurfacesNear, creationFloorSupportAt, creationPositionIsClear, type CreationNavigation } from './creation/navigation';
import { canFinishWildsLedgeFrom, wildsLedgeCoordinates, wildsLedgeLanding, WILDS_LEDGE_HANG_HEIGHT, WILDS_LEDGE_STAND_OFF, type WildsClimbLedge } from './wilds-ledge-traversal';
import { WILDS_PLAYER_BODY_HEIGHT, WILDS_PLAYER_BODY_RADIUS } from './wilds-player-body';
import { wildsStructureSupportAt, wildsStructureSupportsNear, type WildsStructureSupport } from './wilds-structure-support';

type Point = Readonly<{ x: number; y: number; z: number }>;
type ConstructionLedgeSource = Readonly<{
  creationNavigation?: CreationNavigation;
  structureSupports?: readonly WildsStructureSupport[];
}>;

type Deck = Readonly<{ id: string; x: number; y: number; z: number; halfX: number; halfZ: number; yaw: number }>;

function appendDeckLedges(result: WildsClimbLedge[], deck: Deck, spaceId: string, from: Point, heading: number, navigation?: CreationNavigation) {
  const rise = deck.y - from.y;
  if (rise < .55 || rise > 2.68 || Math.hypot(from.x - deck.x, from.z - deck.z) > Math.hypot(deck.halfX, deck.halfZ) + 1) return;
  const vault = rise <= 1.03;
  // Only a genuine exposed deck of sufficient depth can support a mantle.
  for (let side = 0; side < 4; side++) {
    const depth = side % 2 ? deck.halfX : deck.halfZ;
    const halfWidth = side % 2 ? deck.halfZ : deck.halfX;
    if (depth < .60 || halfWidth < .47) continue;
    const face = deck.yaw + side * Math.PI / 2;
    if (Math.cos(heading - face) < .48) continue;
    const sin = Math.sin(face), cos = Math.cos(face);
    const edge = { id: `construction-lip:${deck.id}:${side}`, spaceId, x: deck.x + sin * depth, y: deck.y,
      z: deck.z + cos * depth, heading: face, halfWidth, vault };
    const { along } = wildsLedgeCoordinates(edge, from);
    const grip = Math.max(-halfWidth + .24, Math.min(halfWidth - .24, along));
    if (!canFinishWildsLedgeFrom(edge, from, grip)) continue;
    if (navigation) {
      const outside = { x: edge.x + cos * grip + sin * WILDS_LEDGE_STAND_OFF, z: edge.z - sin * grip + cos * WILDS_LEDGE_STAND_OFF,
        y: edge.y - (vault ? .28 : WILDS_LEDGE_HANG_HEIGHT) };
      if (!creationPositionIsClear(navigation, spaceId, outside, WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_BODY_HEIGHT)
        || !creationPositionIsClear(navigation, spaceId, wildsLedgeLanding(edge, grip), WILDS_PLAYER_BODY_RADIUS, WILDS_PLAYER_BODY_HEIGHT)) continue;
    }
    result.push(edge);
  }
}

/** Contact derives from the admitted live deck, including its current rotation and scale. */
export function projectWildsConstructionLedges(source: ConstructionLedgeSource, spaceId: string, from: Point, heading: number) {
  const result: WildsClimbLedge[] = [];
  const navigation = source.creationNavigation;
  if (navigation) for (const [id, { value }] of creationClimbSurfacesNear(navigation, spaceId, from)) {
    appendDeckLedges(result, { id, ...value.center, yaw: value.yaw, halfX: value.halfExtents.x, halfZ: value.halfExtents.z }, spaceId, from, heading, navigation);
  }
  for (const support of wildsStructureSupportsNear(source.structureSupports ?? [], from)) {
    appendDeckLedges(result, { id: support.id, ...support.center, y: support.deckY, yaw: support.rotationQuarterTurns * Math.PI / 2,
      halfX: support.halfWidth, halfZ: support.halfLength }, spaceId, from, heading, navigation);
  }
  return result;
}

export function wildsConstructionLedgeFloor(source: ConstructionLedgeSource, spaceId: string, position: Point) {
  const created = source.creationNavigation && creationFloorSupportAt(source.creationNavigation, spaceId, position, .04);
  const built = wildsStructureSupportAt(position, source.structureSupports, .04, position.y);
  return Math.max(created?.deckY ?? -Infinity, built?.deckY ?? -Infinity);
}
