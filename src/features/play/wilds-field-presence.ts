import {worldDistance as presenceDistanceForStack} from "./wilds-world-frame";
import { numericAxis, WORLD_CELL } from "./wilds-world-address";
import { validBuildNotice } from "./wilds-building-notices";
import { CROWD_LIMIT, CROWD_RANGE, crowdPose, type CrowdPose } from "./wilds-walking-crowd";
import { projectPeer, WILDS_PRESENCE_TTL_MS, type WildsPresence } from "./multiplayer-core";
import { sanitizeWildsRoamingPresence } from "./wilds-roaming-presence";

import type { WorldPoint as Point } from "./wilds-world-frame";
type Entry = { player: WildsPresence; room: string; seen: number; cells: string[]; slot?: number; stack?: string; notice?: string };
const cell = (v: number) => Math.floor(v / WORLD_CELL);
const cellKey = (x:number,z:number,origin?:Point["origin"]) => origin
  ? String(BigInt(origin.regionX)+BigInt(x))+":"+String(BigInt(origin.regionZ)+BigInt(z))
  : x + ":" + z;
const key = ({x, z}: Point,origin?: Point["origin"]) => cellKey(cell(x),cell(z),origin);
export const FIELD_PEER_LIMIT = 64;
const range = CROWD_RANGE;

// Spawn points can have thousands of actors at exactly the same coordinate.
// Only split an overcrowded cell. Actors with roaming pets have independent
// distances and must always be considered individually.
class FieldCell {
  readonly rows = new Set<Entry>();
  readonly stacks = new Map<string, Set<Entry>>();

  add(entry: Entry) {
    if (this.rows.size < FIELD_PEER_LIMIT * 4 || entry.player.roamingCreatures?.length) {
      this.rows.add(entry);
      return;
    }
    const id = entry.player.x + ":" + entry.player.z;
    entry.stack = id;
    let stack = this.stacks.get(id);
    if (!stack) this.stacks.set(id, stack = new Set());
    stack.add(entry);
  }

  remove(entry: Entry) {
    if (entry.stack) {
      const stack = this.stacks.get(entry.stack);
      stack?.delete(entry);
      if (!stack?.size) this.stacks.delete(entry.stack);
    } else this.rows.delete(entry);
    return this.rows.size === 0 && this.stacks.size === 0;
  }
}

// A disposable index of the accepted room rows. Never store cards separately,
// extend a lease on read, or use proximity as permission to act for a player.
export class WildsFieldPresence {
  private latest = new Map<string, Entry>();
  private cells = new Map<string, FieldCell>();
  private buckets = new Map<number, Set<Entry>>();
  // Keep public entries addressable by page. Refreshing a pose does not
  // reorder the directory, and closing it does not retain pages on the phone.
  private directory: Entry[] = [];

  private remove(entry: Entry, reuseSlot = false) {
    // A public pose refresh overwrites this same key synchronously. Removing
    // and reinserting every moving explorer forces the global map to rehash.
    if (!reuseSlot) this.latest.delete(entry.player.playerId);
    if (entry.slot !== undefined && !reuseSlot) {
      const tail = this.directory.pop()!;
      if (tail !== entry) {
        this.directory[entry.slot] = tail;
        tail.slot = entry.slot;
      }
    }
    for (const id of entry.cells) {
      if (this.cells.get(id)?.remove(entry)) this.cells.delete(id);
    }
    const bucket = Math.floor(entry.seen/1000);
    const rows = this.buckets.get(bucket);
    rows?.delete(entry);
    if (!rows?.size) this.buckets.delete(bucket);
  }

  replace(room: string, before: readonly WildsPresence[], after: readonly WildsPresence[]) {
    for (const player of before) {
      const entry = this.latest.get(player.playerId);
      if (entry?.room === room) this.remove(entry);
    }
    for (const player of after) this.update(room,player);
  }

  update(room: string, player: WildsPresence, notice?: string) {
    const seen = Date.parse(player.lastSeenAt);
    const old = this.latest.get(player.playerId);
    if (!Number.isFinite(seen) || (old && old.seen > seen)) return;
    const slot = player.status === "private" ? undefined : old?.slot;
    if (old) this.remove(old,slot !== undefined);
    const entry: Entry = {player: player.roamingCreatures?.length
      ? {...player, roamingCreatures:sanitizeWildsRoamingPresence(player, player.roamingCreatures)}
      : player, room, seen, cells:[]};
    // Transient invalidation only. Never copy a hint into a room or proof.
    if (!player.practice && validBuildNotice(notice)) entry.notice = notice;
    this.latest.set(player.playerId,entry);
    const bucket = Math.floor(seen/1000);
    let rows = this.buckets.get(bucket);
    if (!rows) this.buckets.set(bucket,rows = new Set());
    rows.add(entry);
    if (player.status === "private") return;
    entry.slot = slot ?? this.directory.length;
    this.directory[entry.slot] = entry;
    entry.cells.push(key(player,player.origin));
    // A companion may roam near the observer while its owner is far away.
    if (player.roamingCreatures?.length) {
      for (const pet of entry.player.roamingCreatures ?? []) {
        const id = key(pet,player.origin);
        if (!entry.cells.includes(id)) entry.cells.push(id);
      }
    }
    for (const id of entry.cells) {
      let entries = this.cells.get(id);
      if (!entries) this.cells.set(id, entries = new FieldCell());
      entries.add(entry);
    }
  }

  // Call after read() has expired old leases. Skip the viewer without
  // scanning earlier pages. Always recheck visibility and time at the edge.
  page(actorId: string, requested: number, now: number) {
    const own = this.latest.get(actorId)?.slot;
    const count = this.directory.length - Number(own !== undefined);
    const pages = Math.max(1, Math.ceil(count/FIELD_PEER_LIMIT));
    const page = Number.isSafeInteger(requested) ? Math.min(pages-1, Math.max(0,requested)) : 0;
    const players: WildsPresence[] = [];
    for (let i=page*FIELD_PEER_LIMIT; i<Math.min(count,(page+1)*FIELD_PEER_LIMIT); i++) {
      const row = this.directory[own !== undefined && i>=own ? i+1 : i]!;
      if (row.player.status !== "private" && row.player.playerId !== actorId &&
          Math.abs(now-row.seen) <= WILDS_PRESENCE_TTL_MS) players.push(row.player);
    }
    return {players,page,pages};
  }

  read(actorId: string, center: Point, now: number, retain: readonly string[] = [], includeCrowd = false) {
    if (!numericAxis(center.x) || !numericAxis(center.z)) {
      throw new Error("wilds_atlas_position_invalid");
    }
    const cutoff = now - WILDS_PRESENCE_TTL_MS;
    let expired = 0;
    for (const [bucket, rows] of this.buckets) {
      if ((bucket+1)*1000 <= cutoff) expired += rows.size;
    }
    if (expired && expired === this.latest.size) {
      // After a completely idle world, release the disposable indexes in one
      // operation. A single live lease still requires ordinary slot repair.
      this.latest.clear();
      this.cells.clear();
      this.buckets.clear();
      this.directory = [];
    } else if (expired) {
      for (const [bucket, rows] of this.buckets) {
        if ((bucket+1)*1000 <= cutoff) for (const entry of rows) this.remove(entry);
      }
    }
    const pinned = new Set(retain.slice(0,16));
    const players: WildsPresence[] = [];
    const distances: number[] = [];
    const visited = new Set<Entry>();
    const notices = new Set<string>();
    const extra: Entry[] = [];
    const collect = (entry: Entry) => {
      if (!includeCrowd || extra.length >= CROWD_LIMIT) return;
      const p = entry.player;
      if ((center.x-p.x)**2 + (center.z-p.z)**2 <= CROWD_RANGE**2) extra.push(entry);
    };
    const include = (entry: Entry) => {
      const {seen} = entry;
      const p = projectPeer(entry.player,center);
      if (!p) return;
      if (p.playerId===actorId || p.status==="private" || seen<cutoff || seen>now+WILDS_PRESENCE_TTL_MS) return;
      if (entry.cells.length > 1) {
        if (visited.has(entry)) return;
        visited.add(entry);
      }
      let distance = (center.x-p.x)**2 + (center.z-p.z)**2;
      if (entry.notice && distance <= range*range && notices.size < FIELD_PEER_LIMIT) notices.add(entry.notice);
      if (p.roamingCreatures?.length && !p.practice) {
        for (const pet of p.roamingCreatures) distance = Math.min(distance,(center.x-pet.x)**2+(center.z-pet.z)**2);
      }
      if (distance > range*range && !pinned.has(p.playerId) && total > FIELD_PEER_LIMIT) return;
      if (pinned.has(p.playerId)) distance = -1;
      if (includeCrowd) collect(p === entry.player ? entry : {...entry,player:p});
      if (players.length === FIELD_PEER_LIMIT && distance >= distances[FIELD_PEER_LIMIT-1]!) return;
      let at = Math.min(players.length,FIELD_PEER_LIMIT-1);
      while (at && distances[at-1]! > distance) {
        distances[at]=distances[at-1]!;
        players[at]=players[at-1]!;
        at--;
      }
      distances[at]=distance;
      players[at]=p;
    };
    const own = this.latest.get(actorId);
    const total = this.directory.length - Number(own?.slot !== undefined);
    if (total <= FIELD_PEER_LIMIT) {
      for (const entry of this.directory) include(entry);
    } else {
      for (const id of pinned) {
        const entry = this.latest.get(id);
        if (entry) include(entry);
      }
      for (let x=cell(center.x-range); x<=cell(center.x+range); x++) {
        for (let z=cell(center.z-range); z<=cell(center.z+range); z++) {
          const nearby = this.cells.get(cellKey(x,z,center.origin));
          if (!nearby) continue;
          for (const entry of nearby.rows) if (!pinned.has(entry.player.playerId)) include(entry);
          for (const stack of nearby.stacks.values()) {
            let remaining = FIELD_PEER_LIMIT;
            for (const entry of stack) {
              if (pinned.has(entry.player.playerId) || entry.player.playerId === actorId ||
                  entry.seen < cutoff || entry.seen > now + WILDS_PRESENCE_TTL_MS) continue;
              include(entry);
              // All later entries tie. Retained peers were included up front.
              if (--remaining <= 0 && (!includeCrowd || extra.length >= CROWD_LIMIT ||
                  presenceDistanceForStack(center,entry.player) > CROWD_RANGE)) break;
            }
          }
        }
      }
    }

    const view: { players: WildsPresence[]; total: number; clusters: never[]; builds?: string[]; crowd?: CrowdPose[] } =
      {players, total, clusters:[], ...(notices.size ? {builds: Array.from(notices)} : {})};
    if (!includeCrowd || extra.length === 0) return view;
    const detailed = new Set(players.map(p => p.playerId));
    const crowd: CrowdPose[] = [];
    for (const entry of extra) {
      if (!detailed.has(entry.player.playerId)) crowd.push(crowdPose(entry.player,entry.seen));
    }
    return {...view, crowd};
  }
}
