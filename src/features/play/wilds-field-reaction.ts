import { favoriteInterest, variation } from "./creature-interests";
import { workLines } from "./field-voice-lines";
import type { DiveSample } from "./wilds-dive";
import type { trailCalendar } from "./wilds-kai-season";
import type { trailInterests, TrailCharacter } from "./companion-presence";
import type { recentTrailStory } from "./creature-continuity";
import type { WildsAnimalSpecies } from "./wilds-animal-ecology";
import type { WildsEcologyFamilyId, WildsEcologySite } from "./wilds-ecology";
import type { WildsDiscoverySiteFamily, WildsDiscoverySiteProjection, WildsDiscoveryRouteRequirement } from "./wilds-discovery-sites";
import { journeyScene, type WildsJourneyMemory } from "./wilds-journey";
import { projectWildsDiscoveryAccess, wildsDiscoveryTitle } from "./wilds-discovery-story";
import { wildsTrailDirection } from "./wilds-journey-discovery";
import { indexWildsPoints } from "./wilds-ordered-spatial-index";

import { projectWorldPoint, worldDistance, carryWorldPoint, type WorldPoint } from "./wilds-world-frame";

type Point = Readonly<WorldPoint>;

// Build only when a companion can offer a route. The runtime replaces
// its site array on changes. Keep only the last exact position in that snapshot.
export function createFieldTrails(sites: readonly WildsDiscoverySiteProjection[]) {
  let query: ReturnType<typeof indexWildsPoints<WildsDiscoverySiteProjection>> | undefined;
  let x = NaN, z = NaN;
  let close: readonly WildsDiscoverySiteProjection[] = [];
  return (player: Point) => {
    if (player.x === x && player.z === z) return close;
    query ??= indexWildsPoints(sites, site => site.entrance);
    x = player.x;
    z = player.z;
    close = query(player, 32).filter(site => {
      const dx = site.entrance.x - x, dz = site.entrance.z - z;
      const squared = dx * dx + dz * dz;
      // Track stays available as the explorer walks closer to a suggestion.
      return squared <= 32 * 32;
    });
    return close;
  };
}
type Tone = "wonder" | "soft" | "alert" | "joy";
export type FieldReaction = {
  offerLight?:boolean;
  route?: WorldPoint & { label:string; companionSite:string };
  key: string; text: string; tone: Tone; target?: Point; named: boolean;
};

// This is a private form of address. Never include it in the voice signature,
// observer history, remote prompts, presence messages or transferred artifacts.
export function explorerFirstName(value?: string | null) {
  const name = value?.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (!name || /^(?:wildz?|wilds?|receiz|guest|player|explorer|trainer|anonymous)(?: explorer)?(?:[ _-]*\d+)?$/i.test(name)
    || /[@/:\u202a-\u202e\u2066-\u2069]/u.test(name)) return "";
  const first = name.split(" ")[0]!;
  return /^[\p{L}][\p{L}\p{M}’'-]{0,23}$/u.test(first) ? first : "";
}

const ecology: Record<WildsEcologyFamilyId, readonly [string,string,string]> = {
  "settlement-distress": ["A distress call. Can we help?", "Someone needs us by those beacons!", "The beacons are steady again. I can breathe."],
  "stormfront": ["That storm is close. Stay with me.", "Hear the storm? Let's find cover.", "Look at the glass the storm left behind."],
  "creature-migration": ["So many little tracks. Let's go quietly.", "They're moving together. Can we watch?", "Look, a nesting place. Soft steps here."],
  "resource-bloom": ["Look what's growing over there!", "A bloom! Let's gather a little.", "See those shoots? The meadow is growing back."],
  "unstable-portal": ["That light is wobbling. Careful.", "The air is folding over there!", "Just a sliver of light left in the rift."],
  "wandering-market": ["A traveling market! Want to look?", "Let's peek at the stalls.", "They left the lanterns along the trail."],
  "echo-ruin": ["Can you hear the echoes in those stones?", "Old stones. Shall we listen?", "I wonder what those stones remember."],
  "convergence-festival": ["A festival! Let's get closer.", "Can we join the celebration?", "The ribbons are still here."]
};

const trail: Record<WildsDiscoverySiteFamily, string> = {
  cave:"A cave", "mountain-pass":"A mountain pass", "hidden-valley":"A hidden valley",
  canyon:"A canyon", "submerged-grotto":"A flooded grotto", reef:"A reef", trench:"A deep trench",
  ruin:"Old ruins", "canopy-route":"A path in the trees", spring:"A spring", cavern:"A cavern", "sky-island":"A floating island"
};

const revisit = {
  camp: ["I remember our fire here. The sparks went so high.", "This was our little patch of warmth."],
  met: ["This is where we met. I remember you.", "Right here. Our very first hello."],
  built: ["We built something together here.", "I remember helping you build here."],
  discovered: ["Remember finding this place together?", "I know this spot. We found it together."],
  harvest: ["We've gathered here together before.", "I remember this gathering spot."],
  home: ["I know this place. We've rested here.", "Remember our quiet time here?"]
} as const;

// One short-lived gesture, scoped to this explorer. A tap alone never
// produces a reaction. Only the accepted card's new cooldown can claim it.
export function createBondResponse() {
  let request: {id:string; prior?:string; until:number} | undefined;
  return {
    request(id:string, prior:string|undefined, now:number) {
      request = {id, prior, until:now + 30000};
    },
    clear() { request = undefined; },
    claim(id:string, cooldown:string|undefined, now:number) {
      if (!request || request.id !== id || !cooldown || cooldown === request.prior) return;
      const {until} = request;
      request = undefined;
      if (now < until) return {moment:Date.parse(cooldown), until};
    }
  };
}

// One short-lived, speaker-bound explanation. A successful action, switch
// or a long interruption invalidates it before any speech can start.
export function createWorkReply() {
  let request: { id: string; reason: keyof typeof workLines; until: number } | undefined;
  return {
    request(id: string, reason: keyof typeof workLines, now: number) {
      request = { id, reason, until: now + 12000 };
    },
    clear() { request = undefined; },
    pending() { return !!request; },
    take(id: string, now: number, memory: FieldAttention): FieldReaction | undefined {
      const pending = request;
      request = undefined;
      if (!pending || pending.id !== id || pending.until <= now) return;
      const key = "work:" + pending.reason;
      if (now - (memory.spoken.get(key) ?? -Infinity) < 10000) return;
      if (!memory.spoken.has(key) && memory.spoken.size >= 64) memory.spoken.delete(memory.spoken.keys().next().value!);
      memory.spoken.set(key, now);
      memory.next = Math.max(memory.next, now + 25500);
      memory.last = workLines[pending.reason];
      return { key, text: memory.last, tone: "soft", named: false };
    }
  };
}

export type FieldObservation = {
  player: Point; firstName: string; seed: number; quiet: boolean;
  companion?: TrailCharacter; tracking?: boolean;
  story?: ReturnType<typeof recentTrailStory>;
  fatigue: number; injuries: number; stage: number;
  weather: "dry" | "rain" | "storm" | "snow" | "shelter";
  travel: "ground" | "air" | "swim";
  dive?: Readonly<DiveSample>;
  barrier?: {kind:"swim"|"climb"|"wall"; potential:boolean; water?:Point & {direction:string}};
  summit?: Readonly<{id:string; first:boolean; rested:boolean}>;
  learning?:boolean;
  signal?: { key: string; medium: "water" | "air" | "ground"; point: Point };
  nearby: readonly WildsEcologySite[];
  trails: readonly WildsDiscoverySiteProjection[] | ReturnType<typeof createFieldTrails>;
  visited: ReadonlySet<string>;
  capabilities: readonly WildsDiscoveryRouteRequirement[];
  shared: readonly WildsJourneyMemory[];
  home?: Point;
  animal?: Point & {id?: string; species?: WildsAnimalSpecies};
  calendar?: ReturnType<typeof trailCalendar>;
  interests?: ReturnType<typeof trailInterests>;
  exposure?: number;
  freezing?: boolean;
  thermal?: "frost" | "heat";
  returning: boolean;
  fire?:Point;
  torch?:boolean;
  canIlluminate?:boolean;
  packFriend?:{name:string;count:number};
  meetDistance?:number;
  element?:string;
};

export function createFieldAttention() {
  return {
    spoken: new Map<string,number>(), next: 0, lastName: -Infinity, last: "", lastBond: "",
    restX:0, restZ:0, restedAt:0, traveled:false, restingTogether:false, suggestedSite:"",
    lastObserved: -1, trailX: 0, trailZ: 0,
    previous: null as Pick<FieldObservation,"meetDistance"|"torch"|"companion"|"weather"|"travel"|"injuries"|"stage"|"fatigue"> | null,
    metAt: -1, greeted: false, lastMemory: "", started: false, lines: 0,
    sighting: null as (Point & {id:string; away:boolean}) | null,
    lastStory: "", arrived: false
  };
}
export type FieldAttention = ReturnType<typeof createFieldAttention>;
// Keep only presentation cooldowns between turns at the front of the party.
// Never replay a stale sighting, injury, route, location or private address.
export function createFieldSession() {
  type Recall = Pick<FieldAttention, "spoken" | "next" | "lastName" | "lastBond" | "lastStory" | "lines" | "greeted">;
  const recent = new Map<string, Recall>();
  return (id: string, memory: FieldAttention) => {
    const prior = recent.get(id);
    if (prior) {
      recent.delete(id);
      Object.assign(memory, prior);
    }
    return () => {
      const { spoken, next, lastName, lastBond, lastStory, lines, greeted } = memory;
      if (recent.size >= 24) recent.delete(recent.keys().next().value!);
      recent.set(id, { spoken, next, lastName, lastBond, lastStory, lines, greeted });
    };
  };
}

const distance = (p:Point,q:Point) => Math.hypot(p.x-q.x,p.z-q.z);

// Session-local presentation only. Sample fresh conditions instead of
// queuing lines about a scene the explorer may already have left.
export function noticeField(state: FieldAttention, o: FieldObservation, now: number, bondMoment?:number): FieldReaction | null {
  // A resumed PWA may still own the same mounted actor. After a long absence
  // reobserve the scene, retaining the leader's actual speech history.
  if (state.lastObserved >= 0 && now - state.lastObserved >= 240000) {
    state.started = state.greeted = state.traveled = state.arrived = false;
    state.previous = state.sighting = null;
  }
  state.lastObserved = now;
  // Replace rather than mutate. A voice preview shares nested values.
  if (state.sighting && !state.sighting.away && distance(state.sighting,o.player) > 14)
    state.sighting = {...state.sighting,away:true};
  if (!state.started) {
    state.started = true;
    state.metAt = now;
    state.restedAt = now;
    state.trailX = state.restX = o.player.x;
    state.trailZ = state.restZ = o.player.z;
    state.lastMemory = o.shared.at(-1)?.id ?? "";
  }
  // A quiet shared stop is earned by travelling, never by leaving a tab open.
  if (Math.hypot(o.player.x-state.restX,o.player.z-state.restZ) > 2) {
    state.restedAt = now;
    state.restX = o.player.x;
    state.restZ = o.player.z;
    state.traveled = true;
    if (o.story && o.story.key !== state.lastStory) state.restingTogether = false;
  }
  const before = state.previous;
  const latest = o.shared.at(-1);
  const fresh = latest && latest.id !== state.lastMemory;
  state.lastMemory = latest?.id ?? "";
  state.previous = { meetDistance:o.meetDistance,torch:o.torch,companion:o.companion, weather:o.weather, travel:o.travel, injuries:o.injuries, stage:o.stage, fatigue:o.fatigue };
  // A private preview must select the same take as the actual reaction.
  // Mix the subject into each draw instead of alternating all pairs together.
  const pick = (a:string,b:string) => {
    const channel=Math.imul(a.length,31)+a.charCodeAt(0)+b.length;
    const draw=variation(o.seed,channel,state.lines)%100;
    const calm=o.quiet || o.companion?.healing || o.companion?.tired;
    if (a===state.last) return b;
    if (b===state.last) return a;
    return calm || draw < (o.companion?.curious ? 25 : 40) ? a : b;
  };
  function say(key:string, words:string, tone:Tone, target?:Point, personal=false, urgent=false): FieldReaction | null {
    if (key !== "bond" && (now < state.next - (key.startsWith("guide:") ? 24500 : urgent ? 15000 : 0) || now - (state.spoken.get(key) ?? -Infinity) < 240000 || words === state.last)) return null;
    const named = personal && !!o.firstName && now - state.lastName >= 180000;
    const text = named ? words.replace(/([.!?])$/, (end) => ", " + o.firstName + end) : words;
    if (named) state.lastName = now;
    state.last = words;
    state.trailX = o.player.x;
    state.trailZ = o.player.z;
    if (!state.spoken.has(key) && state.spoken.size >= 64) state.spoken.delete(state.spoken.keys().next().value!);
    state.spoken.set(key, now);
    state.next = now + 25500 + o.seed % 9000 + (o.quiet ? 9000 : 0);
    state.lines++;
    state.greeted = true;
    return {key,text,tone,target,named};
  }
  if (bondMoment !== undefined) {
    // Use the current surroundings once the preceding sentence finishes.
    // Each choice has an exact public Kokoro take, including on a cold start.
    const close = o.quiet || o.fatigue > 40 || o.injuries > 0;
    const words = close
      ? ["Can we stay like this a little longer?", "I like when it's just the two of us.", "It's easier when we stop together."]
      : ["We make a good team!", "I can feel it all the way to my toes!", "That took practice. Did you notice?"];
    const here = o.travel === "swim" ? "Into the water! I'll stay beside you."
      : o.travel === "air" ? "We're up! Look how small everything is."
      : o.fire ? "If I sit right here, we both get warm."
      : o.weather === "storm" ? "That storm is close. Stay with me."
      : o.freezing || o.weather === "snow" || o.thermal === "frost" ? "Stay near me. I can keep us warm."
      : o.summit || o.weather === "shelter" ? "I like resting here with you."
      : o.shared.at(-1)?.kind === "summit" ? "I know your pace by heart now." : undefined;
    const index = (Math.imul(o.seed ^ bondMoment, 0x9e3779b1) >>> 0) % words.length;
    const previous = state.lastBond;
    const fresh = (line:string) => line !== state.last && line !== previous;
    const line = here && fresh(here) ? here : words.slice(index).find(fresh) ?? words.find(fresh)!;
    state.lastBond = line;
    return say("bond",line,close || line === here ? "soft" : "joy");
  }
  if (before && o.stage > before.stage) return say("growth:"+o.stage, "I feel taller. Do I look different?", "joy", undefined, true, true);
  if (before && o.injuries > before.injuries) return say("hurt", "That stung. Stay close for a little?", "soft", undefined, true, true);
  if (before && (o.injuries < before.injuries || (before.fatigue > 40 && o.fatigue < before.fatigue - 20)))
    return say("care","That feels better. Thank you!", "joy", undefined, true, true);
  const friend = o.companion;
  if (friend && before?.companion) {
    const was = before.companion;
    if (friend.healing && !was.healing)
      return say("worn",o.travel === "swim" ? "Can we swim side by side for a bit?" : pick("Can I walk close for a bit?","Oof. Let's take the easy trail."),"soft",undefined,true,true);
    if (!friend.healing && was.healing)
      return say("healed",o.travel === "swim" ? "I can kick again! Race you up?" : pick("It doesn't hurt to stretch now.","Look! I can bounce again!"),"joy",undefined,true,true);
    if (friend.rank !== undefined && was.rank !== undefined && friend.rank > was.rank)
      return say("ascended:"+friend.rank, pick("I feel different inside. Still me, though.", "I can feel it all the way to my toes!"),"wonder",undefined,true,true);
    if (friend.losses > was.losses)
      return say("loss","I got a little scared. I'm glad you stayed.","soft",undefined,true,true);
    if (friend.wins > was.wins && !friend.healing)
      return say("won",friend.wins===1 ? "Our first win! Did you see me?" : pick("We knew when to move that time.","We make a good team!"),"joy",undefined,true,true);
    if (friend.level !== undefined && was.level !== undefined && friend.level > was.level)
      return say("level:"+friend.level, pick("That took practice. Did you notice?", "I did it! Let's try something harder."),"joy",undefined,false,true);
  }
  // A real failed step can earn a short lesson. The normal speech slot,
  // personal tone and four-minute per-topic cooldown still apply.
  const barrier=o.barrier;
  if (barrier && o.travel!=="air") {
    if (o.travel==="swim" && barrier.kind!=="swim") {
      const water=barrier.water;
      const wall=barrier.kind==="climb"?"The rock rises right here.":"I can't squeeze through here.";
      const steer=water ? "There's deep water to the "+water.direction+"." : pick("Let's follow the edge.","Let's back up and swim around.");
      return say("guide:wall",wall+" "+steer,"alert",water,false,true);
    }
    if (barrier.kind!=="wall" && !o.capabilities.includes(barrier.kind)) {
      const swim=barrier.kind==="swim";
      const reason=barrier.potential ? (swim?"I can't swim that far right now.":"I can't climb this right now.")
        : swim ? pick("That's too deep for me.","I'm better in the shallows.")
          : pick("I can't get a grip here.","That's too steep for me.");
      const help=swim ? "Let a swimmer lead us across." : "Try a climber in the lead.";
      return say("guide:"+barrier.kind,reason+" "+help,"alert",undefined,false,true);
    }
  }
  if (state.suggestedSite && o.visited.has(state.suggestedSite)) {
    const found = latest?.kind === "discovered" && latest.subjectId === state.suggestedSite && worldDistance(o.player,latest.position)<10;
    if (found) {
      const line = say("place:"+latest.id, pick("You followed my trail. We found it!", "There it is! We found it together!"),"joy",projectWorldPoint(latest.position,o.player.origin) ?? undefined,true,true);
      if (line) { state.suggestedSite = ""; return line; }
    } else if (!o.tracking && !fresh) state.suggestedSite = "";
  }
  if (o.meetDistance === undefined || o.meetDistance > 8) state.arrived = false;
  if (o.meetDistance !== undefined && o.meetDistance <= 5 && (before?.meetDistance ?? 0) > 5) state.arrived = true;
  if (state.arrived && o.meetDistance !== undefined && o.meetDistance <= 5) {
    const hello=say("rendezvous",o.quiet?"There they are. Shall we say hello?":"We caught up! Look who’s here!","joy",undefined,false,true);
    if(hello) { state.arrived = false; return hello; }
  }
  if (o.signal && (o.travel !== "swim" || o.signal.medium === "water") && worldDistance(o.player,o.signal.point) <= 28) {
    const lesson = o.learning && !friend?.healing ? o.signal.medium==="air" ? "Look up! Tap the signal in the air." :
      o.signal.medium==="water" ? "There's a signal in the water. Tap the cover there." :
      "Something's hiding there! Tap the cover by the signal." : undefined;
    const line = say("signal:"+o.signal.key, lesson ?? (friend?.healing && friend.losses ? "Movement. Can we watch from here this time?" : o.signal.medium === "water" ? "Something stirred in the water." :
      o.signal.medium === "air" ? "Look up. I caught a little movement!" : "Shh. Something's moving over there."), "alert", projectWorldPoint(o.signal.point,o.player.origin) ?? undefined, false, true);
    if (line) return line;
  }
  const comfortable = !o.injuries && !friend?.tired && !friend?.healing && o.fatigue < 65;
  let localTrails: readonly WildsDiscoverySiteProjection[] | undefined;
  const trailsHere = () => localTrails ??= typeof o.trails === "function" ? o.trails(o.player) : o.trails;
  const isWaterSite = (key: string) => trailsHere().some(site => site.key === key && site.entrance.layer === "water");
  function suggestTrail() {
    if (o.tracking || !comfortable) return null;
    // When caught in a storm on foot, look for an actual cave instead of
    // pointing the explorer up an exposed ridge. In fair weather a curious
    // partner remembers the peaks we have climbed together.
    const interests = o.interests;
    const seekCover = o.weather === "storm" && o.travel === "ground";
    const preferred = interests?.preferred ?? (interests && interests.peaks >= 2 && friend?.curious &&
      o.weather === "dry" && o.travel === "ground" ? "mountain-pass" : undefined);
    const interest=friend && favoriteInterest(o.seed);
    let best: WildsDiscoverySiteProjection | undefined;
    let bestScore = Infinity;
    for (const site of trailsHere()) {
      if (o.travel === "swim" && site.entrance.layer !== "water") continue;
      if (seekCover && (site.entrance.layer !== "ground" || site.interior?.kind !== "cave")) continue;
      if (interests?.avoid?.has(site.family)) continue;
      const dx = o.player.x - site.entrance.x, dz = o.player.z - site.entrance.z;
      const squared = dx*dx + dz*dz;
      if (squared < 25 || squared >= 32*32) continue;
      // Explicit requests outrank curiosity. A favorite can draw attention
      // to a slightly farther opening, never bypass reachability or shelter.
      const score = site.family === preferred ? squared - 32*32 :
        !preferred && !seekCover && site.family===interest?.place ? squared*.65 : squared;
      if (score >= bestScore || o.visited.has(site.key) || state.spoken.has("trail:"+site.key)) continue;
      if (!projectWildsDiscoveryAccess(site,o.capabilities).ready) continue;
      bestScore = score; best = site;
    }
    if (best) {
      const line = say("trail:"+best.key,trail[best.family]+" "+wildsTrailDirection(o.player,{...best.entrance,origin:o.player.origin})+". "+pick("Want to peek?","Let's explore!"),"wonder",best.entrance);
      if (line) line.route = {label:wildsDiscoveryTitle(best.family),
        ...carryWorldPoint(o.player,{x:best.entrance.x,z:best.entrance.z}),companionSite:best.key};
      return line;
    }
    return null;
  }
  // Once submerged, surface weather, land animals and ground memories are out of view.
  if (o.travel === "swim") {
    if (now < state.next || (!fresh && now-state.metAt < 1200)) return null;
    if (!comfortable) return say("rest","Can we float here a little? I'll stay close.","soft");
    if (fresh && latest?.kind === "discovered" && worldDistance(o.player, latest.position) < 10 && isWaterSite(latest.subjectId))
      return say("place:"+latest.id,"We found it down here together!","joy",latest.position);
    const dive = o.dive;
    if (dive && dive.depth > 0 && dive.clearance < .45) {
      const floor = say("dive:limit","That's as deep as we can go here. Let's swim along the edge.","alert");
      if (floor) return floor;
    }
    if (dive && dive.dx*dive.dx + dive.dz*dive.dz > .09) {
      const current = say("dive:current",dive.bubbles ? "See the bubbles bend? That's the way the water's going." :
        "Feel that pull? The water's moving this way.","wonder",{x:o.player.x+dive.dx*6,z:o.player.z+dive.dz*6});
      if (current) return current;
    }
    const route = suggestTrail();
    if (route) return route;
    const known = o.shared.find(m => m.kind === "discovered" && worldDistance(m.position,o.player) <= 7 &&
      isWaterSite(m.subjectId));
    if (known) {
      const line = say("place:"+known.id,"I remember this dive. We found this spot together.","soft",projectWorldPoint(known.position,o.player.origin) ?? undefined);
      if (line) return line;
    }
    if (dive && dive.depth >= 4) {
      const deep = say("dive:deep","Look up. The surface is so far above us now.","wonder");
      if (deep) return deep;
    }
    if (dive?.bubbles) {
      const line = say("dive:bubbles",pick("Watch the little bubbles race us up!", "Those bubbles tickle. Can we follow one?"),"joy");
      if (line) return line;
    }
    return before?.travel !== "swim" ? say("swim","Into the water! I'll stay beside you.","joy") : null;
  }
  for (const site of o.nearby) {
    if (distance(site.position,o.player) > Math.min(22, site.radius+10)) continue;
    if (site.phase !== "active" && site.phase !== "discovered" && site.phase !== "aftermath") continue;
    const words = ecology[site.familyId];
    const after = site.phase === "aftermath";
    const danger = !after && (site.familyId==="stormfront" || site.familyId==="settlement-distress" || site.familyId==="unstable-portal");
    let detail = after ? words[2] : pick(words[0],words[1]);
    if (!after && o.calendar && friend && site.familyId === "creature-migration") {
      const little = o.interests?.wildlife ? "Watch the little ones with me." :
        friend.curious && comfortable ? "How do they keep up?" : "Let's give them room.";
      const together = (o.exposure ?? 0) >= .4;
      detail = together ? `They're huddling around the little ones. ${o.quiet || !comfortable ? "Can we stay close too?" : "See how close they walk?"}` :
        `The little ones walk between the grown-ups. ${little}`;
    } else if (!after && o.calendar && friend && site.familyId === "resource-bloom" && (o.exposure ?? 0) >= .4) {
      detail = friend.curious ? "See those flowers folding in? Let's watch them." : "The blooms are tucking in. Can we stop here?";
    }
    const line = say(site.id+(after ? ":after" : ":near"), detail,
      danger ? "alert" : after ? "soft" : "wonder", site.position, false, danger || after);
    if (line) return line;
  }
  if (now < state.next || (!fresh && now-state.metAt < 1200)) return null;
  const story = o.story;
  function recollect() {
    if (!story || !comfortable || state.lastStory === story.key) return null;
    const bright = !o.quiet && (friend?.curious || o.seed % 2 === 1);
    const line = say(story.key, bright ? story.bright : story.soft, bright ? "wonder" : "soft");
    if (line) state.lastStory = story.key;
    return line;
  }
  if(o.fire && o.travel==="ground" && distance(o.fire,o.player)<4) {
    const familiar=o.packFriend;
    if (!familiar && o.weather === "dry") {
      const line = recollect();
      if (line) return line;
    }
    const words=friend?.healing || friend?.tired ? "Could we rest here? The warmth helps." :
      o.freezing || o.weather==="snow" ? "Watch the snow disappear over our fire." :
      o.weather==="storm" || o.weather==="rain" ? "Hear that hiss? Rain on the coals." :
      familiar && familiar.count>1 ? pick("I saved a warm spot for "+familiar.name+".",familiar.name+" and I know this little ritual.") :
      familiar ? "Come sit by me, "+familiar.name+"!" :
      o.element==="Ember" ? "That little flame moves just like me!" :
      pick("If I sit right here, we both get warm.","One spark, two sparks… there goes another!");
    const warm=say("campfire",words,friend?.curious && !friend.healing?"wonder":"soft",o.fire);
    if(warm) return warm;
  }
  if(o.canIlluminate && !o.fire && !o.torch && o.travel==="ground") {
    const offer=say("offer-light",pick("It’s dark. Want a little light?","I can light the way. Shall I?"),"soft");
    if(offer) return {...offer,offerLight:true};
  }
  if(o.torch && !before?.torch) {
    const line=say("torch",pick("We’re taking a little bit of camp with us.","Look at our shadows walking together!"),"wonder");
    if(line) return line;
  }
  if (o.injuries || friend?.healing || o.fatigue >= 70) {
    const line = say("rest", o.injuries || friend?.healing ? "I'm a little sore. Can we rest?" : "My legs feel heavy. Let's take a breath.", "soft", undefined, true);
    if (line) return line;
  }
  if (o.travel === "ground" && o.summit) {
    const {id,first,rested} = o.summit;
    const note = o.shared.find(m => m.subjectId === id && m.kind === (rested ? "summit-rest" : "summit"));
    if (note) {
      const words = o.weather === "storm" ? (o.freezing ? "The snow's blowing across the peak. Let's get below it." : "That wind's fierce up here. Let's find cover.") :
        rested ? pick("You fell asleep up here. I stayed close.", "Remember your nap on top of the world?") :
        first ? pick("We made it! Can we stay up here a little?", "All that sky, just for us!") :
        pick("I remember this peak. Come sit with me?", "Our mountain! I missed this view.");
      const line = say("place:"+note.id,words,o.weather === "storm" ? "alert" : first && !rested ? "joy" : "soft",undefined,true);
      if (line) return line;
    }
  }
  const event=fresh && journeyScene(latest);
  if (event && event !== "summit" && event !== "summit-rest" && worldDistance(o.player,latest.position) < 10) {
    const words = {river:"Our suit won!",higher:"Five calls in a row!",lantern:"You won! Shall I deal again?",circuit:"Across the line together!",camp:"Our fire caught!",built:"We made that together!",discovered:"We found it!",home:"I like resting here with you.",harvest:"Good teamwork!",met:"Hello. Can I come with you?"};
    return say("place:"+latest.id,words[event],"joy",projectWorldPoint(latest.position,o.player.origin) ?? undefined,true);
  }
  // A finished lap or hand belongs to this companion, even when the
  // table shares a roof with earlier rests. Never claim a table remains.
  if (comfortable && o.travel==="ground" && !o.summit) {
    for (let i=o.shared.length-1;i>=0;i--) {
      const note=o.shared[i]!;
      const scene=journeyScene(note);
      if ((scene!=="lantern" && scene!=="circuit" && scene!=="river" && scene!=="higher") || worldDistance(o.player,note.position)>7) continue;
      const words=scene==="river" ? "We won River 31 here. Want me to watch the discards again?" :
        scene==="higher" ? "Five calls in a row here. Another round of Higher or lower?" :
        scene==="lantern" ? pick("Remember the hand you won here?", "You beat me at Lantern 21 here. Rematch?") :
        pick("Remember crossing the finish here?", "We ran this circuit together. Shall we try for a faster lap?");
      const line=say("place:"+note.id,words,"soft",projectWorldPoint(note.position,o.player.origin) ?? undefined);
      if (line) return line;
      break;
    }
  }
  // Recall a sequence only when this leader actually shared both moments here.
  if (o.travel === "ground" && comfortable && o.shared.length > 1) {
    const meeting = o.shared.find(m => m.kind === "met" && worldDistance(m.position,o.player) <= 7);
    const later = meeting && o.shared.find(m => m.timestamp > meeting.timestamp &&
      (m.kind === "built" || m.kind === "camp" || journeyScene(m) === "home") && worldDistance(m.position,meeting.position) <= 7 && worldDistance(m.position,o.player) <= 7);
    if (meeting && later) {
      const words = later.kind === "built" ? "We met here. Then we built something here together." :
        later.kind === "camp" ? "Our first hello and a campfire, right here. Remember?" :
        "This is where we met. Now it feels like home.";
      const line = say("place:"+later.id,words,"soft",projectWorldPoint(meeting.position,o.player.origin) ?? undefined);
      if (line) return line;
    }
  }
  for (const memory of o.shared) {
    if (memory.kind==="summit" || memory.kind==="summit-rest" || journeyScene(memory)!==memory.kind) continue;
    if (worldDistance(o.player,memory.position)>7 || (memory.kind==="camp" && o.fire)) continue;
    const words = memory.kind === "met" && friend && friend.bond >= 55
      ? pick("This is where we met. I know your footsteps now.", "Our first hello was here. Look how far we’ve come!")
      : memory.kind === "home" && o.weather === "shelter" && o.freezing ? "I know this roof. We can watch the snow from here."
      : memory.kind === "home" && o.weather === "shelter"
        ? pick("Same roof, same little taps. I like being back.", "Our roof sounds like a drum in the rain!")
        : memory.kind === "discovered" && friend?.curious
          ? "We found this place together. What did we miss the first time?"
          : pick(revisit[memory.kind][0],revisit[memory.kind][1]);
    const line = say("place:"+memory.id, words,"soft",projectWorldPoint(memory.position,o.player.origin) ?? undefined,memory.kind==="met");
    if (line) return line;
  }
  const homeRange = o.home && distance(o.player,o.home);
  if (o.home && homeRange !== undefined && homeRange < 18 && homeRange >= 6 && o.shared.some(m=>m.kind==="home" && worldDistance(m.position,o.home!)<6)) {
    const line = say("porch", friend?.tired || friend?.healing ? "There's our shelter. Can we stop here?" :
      pick("I'd know our little porch anywhere.","Home! Race you to the door?"),"joy",o.home);
    if (line) return line;
  }
  if (o.home && homeRange !== undefined && homeRange < 6) {
    const line = say("home","We're home. Let's stay a moment.", "soft", o.home, true);
    if (line) return line;
  }
  if (before && o.weather === "dry" && ["storm","rain","snow"].includes(before.weather)) {
    const line = say("clear", before.weather === "storm" ? "It's quiet again. I was glad you were here." :
      before.weather === "snow" ? "The last flake! Did you catch it?" : "The rain stopped. I miss the little taps.", "soft");
    if (line) return line;
  }
  if (o.thermal && o.calendar && friend && o.travel === "ground" && !o.fire && !o.tracking) {
    const cold = o.thermal === "frost";
    const sensation = cold ? "That " + o.calendar.monthName + " air bites a little." : "I can feel the heat coming up from the trail.";
    const preference = cold ? o.element === "Ember" ? "Come share my warmth." :
      o.quiet || friend.tired ? "Stay close?" : "Let's keep moving." :
      friend.curious ? "Can we find some shade?" : "A shady spot sounds good.";
    const line = say(o.thermal, sensation + " " + preference, "soft");
    if (line) return line;
  }
  if (o.weather !== "dry") {
    const words = {storm:"The wind's picking up. Stay close.",rain:"Listen to the rain. All those tiny taps.",snow:"Snow! Catch one before it melts.",shelter:"Hear the rain on the roof?"};
    const month = o.calendar?.monthName;
    const feeling=o.weather==="shelter" && o.freezing ? "The flakes can't reach us under here." :
      o.weather==="storm" && o.freezing ? "Snow in the wind! Stay close to me." :
      o.weather==="snow" && month && o.interests?.snow ? `Look! ${month} snow. Can we catch a flake together?` :
      o.weather==="snow" && month && o.element!=="Ember" && friend?.curious ?
        `Snow in ${month}! ${o.interests?.gesture === "ear-flick" ? "I want to catch one on my ear." : "Can we catch one?"}` :
      o.weather==="shelter" && before?.weather==="storm" ? "Hear that? The thunder sounds smaller in here." :
      o.weather==="storm" && (o.quiet || friend?.healing) ? "That rumble… can I walk on your side?" :
      o.weather==="rain" && friend?.curious ? "The raindrops are racing. See them?" :
      o.weather==="snow" && o.element==="Ember" ? "Stay near me. I can keep us warm." : words[o.weather];
    const line = say(o.weather, feeling, o.weather==="storm"?"alert":"soft");
    if (line) return line;
  }
  if (o.travel === "ground" && before && before.travel !== "ground" && o.weather === "dry" && comfortable) {
    const words = before.travel === "swim"
      ? o.element === "Ember" ? "Whew. Let me dry off beside you." : pick("I can still feel the waves.", "Stand back. I need a good shake!")
      : pick("I missed the sound of your steps.", "My feet still think we’re flying!");
    const line = say("land:" + before.travel, words, o.quiet ? "soft" : "joy");
    if (line) return line;
  }
  if (o.travel === "air" && before?.travel !== o.travel)
    return say(o.travel,"We're up! Look how small everything is.","joy");
  if (!state.greeted && now - state.metAt < 12000 && !o.tracking && o.travel === "ground") {
    const storyLine = recollect();
    if (storyLine) return storyLine;
  }
  if (o.animal) {
    const again = state.sighting?.away && state.sighting.id === o.animal.id;
    const animal = o.animal.species === "ground-bird" ? "bird" : o.animal.species === "meadow-goat" ? "goat" : o.animal.species;
    const words = again && animal ? "It's that same " + animal + "! " + (o.quiet ? "Let's watch from here." : "Think it knows us too?") :
      o.animal.species === "hare" ? pick("Look at those ears. Can the hare hear us?", "A hare! I bet I could hop like that.")
      : o.animal.species === "ground-bird" ? pick("Shh. A little bird. Let's stay still.", "That bird spotted us! Should I say hello?")
      : o.animal.species === "meadow-goat" ? pick("A meadow goat. Let's give it room.", "Oh! A goat. Do you think it likes me?")
      : "Easy now. Let's watch without scaring them.";
    const line = say(again ? "wildlife:return" : "wildlife",words, "soft", o.animal);
    if (line && o.animal.id) state.sighting = {id:o.animal.id,x:o.animal.x,z:o.animal.z,away:false};
    if (line) return line;
  }
  const suggestion = suggestTrail();
  if (suggestion) return suggestion;
  if (friend && !state.restingTogether && state.traveled && now-state.restedAt>8500 &&
      (o.shared.length>0 || friend.bond>=55 || story) && o.travel==="ground" && o.weather==="dry" && !o.tracking) {
    const memory = recollect();
    if (memory) { state.restingTogether = true; return memory; }
    const words = friend.healing ? "It's easier when we stop together." :
      friend.healed ? "I still remember you helping me heal." :
      friend.wins && friend.confidence>.6 ? "Even after a win, I like this part best." :
      pick("I like when it's just the two of us.","Can we stay like this a little longer?");
    const line = say("quiet",words,"soft",undefined,true);
    if (line) state.restingTogether = true;
    return line;
  }
  if (!state.greeted && now - state.metAt < 12000) {
    if (o.returning || state.lines) return say("return",pick("I'm glad you're back.","There you are! I missed you."),"soft",undefined,true);
    if (o.learning && o.travel==="ground" && !o.summit && o.weather==="dry") {
      return say("join",o.quiet ? "Tap the ground to scan for company." : "Tap the ground to scan for a wild creature.","wonder");
    }
    return say("join",pick("I'll stay close. Shall we explore?","I'm ready! You pick the trail."),"joy",undefined,true);
  }
  // On explored trails there may be no new sites to suggest. React to real
  // progress, never a timer alone, and let specific observations win first.
  if (friend && comfortable && o.travel === "ground" &&
      Math.hypot(o.player.x - state.trailX, o.player.z - state.trailZ) >= 100) {
    const interest = o.interests;
    const invitation = interest && (friend.curious && interest.peaks >= 2 ? "Another peak together? I like seeing the trail from above." :
      interest.camps >= 2 && o.quiet ? "Can we pick a new camp together? I'll stay close." :
      interest.discoveries >= 2 ? "We've found so much together. Which way haven't we tried?" : undefined);
    return say("stride", invitation ?? (friend.curious
      ? pick("We've come a long way. What's around the next bend?", "Can I take the lead for a little bit?")
      : pick("Listen. Our steps are in time.", "I know your pace by heart now.")), "soft", undefined, true);
  }
  return null;
}

export function personalAddress(firstName: string, message: string, recent: boolean) {
  if (/^(?:hey[, ]+)?(?:what(?:'s|’s| is) my (?:first )?name|do you (?:know|remember) my name|say my name|what do you call me)[?.! ]*$/i.test(message))
    return { direct:true, words:firstName ? `You're ${firstName}. I know that one!` : "What do you like to be called?" };
  if (firstName && !recent && /^(?:i['’]m back|i missed you|i love you|good ?night)[.! ]*$/i.test(message))
    return { direct:false, words:`${firstName}… ` };
  return null;
}
