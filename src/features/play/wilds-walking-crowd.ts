import { projectPeer, WILDS_PRESENCE_TTL_MS, type WildsPresence } from "./multiplayer-core";
import { creationFrameOffset } from "./creation/frame";
import { sameOrigin, type WorldPoint } from "./wilds-world-frame";

// Disposable public poses only. A pose cannot qualify a trade, duel or build.
export type CrowdPose = readonly [id: string, x: number, z: number, female: 0 | 1, lastSeen: number];
export const CROWD_LIMIT = 4096;
export const DETAIL_RANGE = 12;
export const CROWD_RANGE = 48;
export const EMPTY_CROWD: readonly CrowdPose[] = [];

// A crowd packet uses a single observer frame for every compact row. Cross
// the boundary immediately, even if a response for the previous frame is late.
export function crowdInFrame(rows:readonly CrowdPose[], from:WorldPoint["origin"], to:WorldPoint["origin"]){
  if (!rows.length || sameOrigin(from,to)) return rows;
  const offset = creationFrameOffset({x:0,z:0,origin:from},to);
  if (!offset) return EMPTY_CROWD;
  return rows.map(([id,x,z,style,seen]):CrowdPose => [id,x+offset.x,z+offset.z,style,seen]);
}

export function crowdPose(p: WildsPresence, seen = Date.parse(p.lastSeenAt)): CrowdPose {
  return [p.playerId, p.x, p.z, p.style === "female" ? 1 : 0, seen];
}

// Merge only on packet arrival. Let the full actors take over by identity,
// without creating another avatar, a second presence lease or a second poll.
export function mergeWalkingCrowd(previous: readonly CrowdPose[], incoming: readonly CrowdPose[],
  players: readonly WildsPresence[], self: string, center: WorldPoint, now = Date.now(), raw = players) {
  if (!previous.length && !incoming.length && !players.length) return EMPTY_CROWD;
  const outside = new Map<string,number>();
  const rows = new Map<string, CrowdPose>();
  const admit = (row: CrowdPose) => {
    const [id,x,z,,seen] = row;
    if (id === self || !(Math.abs(now-seen) <= WILDS_PRESENCE_TTL_MS)) return;
    const prior = rows.get(id);
    if ((prior && prior[4] >= seen) || (outside.get(id) ?? -Infinity) >= seen) return;
    if ((center.x-x)**2 + (center.z-z)**2 > CROWD_RANGE**2) {
      outside.set(id,seen);
      rows.delete(id);
      return;
    }
    if (prior || rows.size < CROWD_LIMIT) rows.set(id,row);
  };
  // New rows have priority over stale overlap. Stale packets cannot rewind.
  for (const p of players) if (p.status !== "private") {
    const peer = sameOrigin(p.origin,center.origin) ? p : projectPeer(p,center);
    if (peer) admit(crowdPose(peer));
  }
  incoming.forEach(admit);
  previous.forEach(admit);
  // livePeers has already removed private rows. Apply the withdrawal to
  // silhouettes too, including a cached one from the last visible packet.
  for (const p of raw) if (p.status === "private") {
    const visible = rows.get(p.playerId);
    if (visible && Date.parse(p.lastSeenAt) >= visible[4]) rows.delete(p.playerId);
  }
  if (!rows.size) return EMPTY_CROWD;
  if (rows.size === previous.length && previous.every(p => {
    const row = rows.get(p[0]);
    return row && row[4]===p[4] && row[1]===p[1] && row[2]===p[2] && row[3]===p[3];
  })) return previous;
  return Array.from(rows.values());
}
