import { selectJourneyMemory, asksAboutJourney, isSummitMemory, sanitizeWildsJourney, type WildsJourneyKind, type WildsJourneyMemory } from "./wilds-journey";
import type { CreatureBrainProjection } from "./creature-consciousness";
import type { TrailConversation } from "./creature-conversation";

// A small set of present observations, never an inventory, command or history.
// Keep the scene closed to user-provided labels and arbitrary model instructions.
const observations = [
  "in-flight", "indoors", "summit", "steep", "water", "bridge-site", "work-in-progress",
  "home-nearby", "workbench-nearby", "cache-nearby", "need-timber", "need-stone",
  "timber-nearby", "stone-nearby", "shelter-materials", "workbench-materials", "cache-materials",
  "bridge-materials", "climb-contact", "can-climb", "climber-in-pack", "needs-rest-to-climb",
  "ground-grass", "ground-sand", "ground-trail", "ground-soil", "ground-rock", "shallow-water", "deep-water",
  "tracked-point", "hint-air", "hint-ground", "hint-water"
] as const;
export type TrailObservation = typeof observations[number];
const known = new Set<string>(observations);
export function readTrailObservations(value: unknown): TrailObservation[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > observations.length
    || !value.every(item => typeof item === "string" && known.has(item))) return;
  return [...new Set<TrailObservation>(value)];
}

export function trailQuestion(message:string) {
  const words = message.toLowerCase().replaceAll("’","'");
  if (/\b(?:been here|come here before|recognize this place|visited this (?:place|spot))\b/.test(words)) return "visit";
  if (asksAboutJourney(words)) return "travel";
  if (/\b(?:our first day|the day we met|when we first met)\b/.test(words)) return "beginning";
  if (/\b(?:while i was (?:gone|away|asleep)|since i left|while i slept)\b/.test(words)) return "away";
  if (/\b(?:what|where|should|could|can|let's|want to|how)\b.*\b(?:build|construct|set up camp|make a shelter)\b/.test(words)) return "build";
  if (/\b(?:why|how|can|can't|cannot|help)\b.*\b(?:climb|scale|up this (?:slope|mountain|hill))\b/.test(words)) return "climb";
  if (/\b(?:where (?:should|can|could|do|shall) we (?:go|head|explore)|what should we explore|where (?:to )?next)\b/.test(words)) return "route";
  if (/\b(?:what (?:can|do) you see|what's around us|where are we)\b/.test(words)) return "look";
}

// Journal coordinates are horizontal. They cannot identify an underground
// room, a point in flight or the same summit from the valley below.
// The preview and the submitted reply consult the same local journal.
// Only the kind enters the scene. Re-read on send in case the player moved.
export function previewJourneyKind(question:"travel"|"visit", words:string,
  memories:readonly WildsJourneyMemory[], id:string, position:{x:number;z:number}, place?:string) {
  return question==="travel" ? selectJourneyMemory(memories,id,words,position)?.kind
    : sharedTrailNote(memories,id,position,place);
}

export function sharedTrailNote(memories:readonly WildsJourneyMemory[], id:string,
  position:{x:number;z:number}, place?:string): WildsJourneyKind | undefined {
  if (place !== "on land" && place !== "mountain summit") return;
  return sanitizeWildsJourney(memories).reverse().find(note => note.companionId === id
    && isSummitMemory(note) === (place === "mountain summit")
    && Math.hypot(note.position.x-position.x,note.position.z-position.z) <= 8)?.kind;
}
const notes:Record<WildsJourneyKind,string> = {
  met:"our first meeting", harvest:"gathering supplies together", built:"building together",
  discovered:"a discovery together", home:"resting at home", camp:"our campfire",
  summit:"our climb to the summit", "summit-rest":"resting together on the peak"
};

const stops:Record<WildsJourneyKind,string> = {
  met:"Your journal marks our first meeting place.",
  harvest:"Your notes mark a gathering spot.",
  built:"Your journal marks our building site.",
  discovered:"Your journal marks a discovery along the way.",
  home:"Your notes point to a rest at home.",
  camp:"Your journal marks our campfire.",
  summit:"Your notes point to a mountain summit.",
  "summit-rest":"Your notes mention a rest on the peak."
};

export function trailAnswers(brain:CreatureBrainProjection, message:string, scene:TrailConversation|undefined,
  voice:{together:string; pause:string; tired:boolean; shy:boolean; detail:string}) {
  const topic = trailQuestion(message);
  if (!topic) return;
  const {together,pause,tired,shy,detail} = voice;
  const {capture,continuity} = brain.memory;
  const home = capture.habitat.split(" · ")[0]!;
  if (topic === "beginning") {
    const origin = capture.kind === "fusion" ? "I carry two family lines." :
      (capture.kind === "starter" || capture.encounterId.startsWith("starter")) ? "My story began as a starter." : "I think of my first home.";
    return [origin + " " + home + " is where my story starts. What stood out to you?",
      "When I think of my beginnings, I think of " + home + ". What was the first thing you noticed about me?"];
  }
  if (topic === "away") {
    const events = continuity?.livedEvents ?? [];
    let latest;
    for (let index=events.length-1; index>=0; index--) {
      const event=events[index]!;
      if (["explore","discover","meet","bond","barter-keepsake","feed","comfort","treat","neglect"].includes(event.kind)) {
        latest=event;
        break;
      }
    }
    if (!latest) return ["I've no new roaming story to tell. What did I miss on your side?",
      "I don't know how long you were away. " + together];
    // The event has a proven time, but the explorer's absence may not.
    const summary = latest.summary;
    return ["The last thing I can place is this. " + summary, summary + " What happened on your side?"];
  }
  if (topic === "travel") {
    const note=scene?.sharedNote;
    return note ? [stops[note] + " What do you remember about it?",
      stops[note] + " " + (tired ? pause : together)]
      : ["I can't place our last stop. What do you remember about it?",
        "Which way did we come from? I want to remember the route with you."];
  }
  if (topic === "visit") {
    const note = scene?.sharedNote;
    return note ? ["Your journal marks " + notes[note] + " near here. Does it feel the same to you?",
      "There's a note about " + notes[note] + " close by. What do you notice this time?"]
      : ["I'm not sure we've been here together. What looks familiar to you?",
        "I can't place this spot yet. Shall we pick a landmark?"];
  }
  const facts = scene?.observations;
  const has = (fact:TrailObservation) => facts?.includes(fact);
  const wet = scene?.conditions === "underwater" || has("water");
  const storm = scene?.conditions === "storm" || scene?.conditions === "snowstorm";
  if (topic === "build") {
    if (has("in-flight")) return ["Let's land first. I'd like to find a level spot for a shelter."];
    if (has("indoors")) return ["I'd look outside for a dry spot before we start a shelter."];
    if (has("work-in-progress")) return ["There's a build close by. Shall we finish that one together first?",
      "I'd check what the nearby site still needs before starting another project."];
    if (wet) return [has("bridge-site") && has("bridge-materials")
      ? "These banks could take a trail bridge. We've got the materials. Shall we try it?"
      : "Let's find dry ground for a shelter. A bridge needs two level banks.", "I'd start on shore, above the waterline."];
    if (has("steep") || has("summit")) return ["I'd look for a level ledge before we build. A little shelter away from the edge, maybe?",
      "Let's get away from the drop first. I'd rather sleep somewhere flat."];
    if (has("home-nearby") && !has("workbench-nearby") && has("workbench-materials"))
      return ["A workbench near home would be handy. We've got the materials for one."];
    if (has("workbench-nearby") && !has("cache-nearby") && has("cache-materials"))
      return ["What about a trail cache by the workbench? We could keep our supplies close."];
    const need = has("need-timber") ? "timber" : has("need-stone") ? "stone" : undefined;
    const idea = storm ? "I'd put shelter first." : shy ? "I'd like a quiet trail shelter." : "How about a trail shelter?";
    const next = need ? (has(need === "stone" ? "stone-nearby" : "timber-nearby")
      ? "We need more " + need + ", and I spotted some nearby." : "Let's gather more " + need + " first.")
      : has("shelter-materials") ? "We have the materials. Let's find a clear spot." : "Let's look for dry ground and gather timber and stone.";
    const afterwards = need ? "Once we find enough "+need+", could we choose a spot together?" :
      storm ? "Can we make a place to wait out the storm?" :
      "After the shelter, could we put a workbench nearby? I'd like a place to make things together.";
    return [idea + " " + next, next + " I'd love a place to rest with you.", afterwards];
  }
  if (topic === "climb") {
    const face = has("climb-contact") || has("steep") ? "That's a steep face." : "I'd look for a gentler slope.";
    const help = has("can-climb") ? "I can climb. Try a lower ledge and work up from there." :
      has("climber-in-pack") ? "We have a climber with us. Let them lead us up." :
      has("needs-rest-to-climb") ? "I'm not ready to climb right now. Can we rest or switch leaders?" :
      "Try putting a climber in the lead.";
    return [face + " " + help, help + " I'd take it one ledge at a time."];
  }
  if (topic === "route" && (tired || storm)) return [tired ? pause : together, "Let's find somewhere safe to rest before we go farther."];
  const signal = has("hint-air") ? "above us" : has("hint-water") ? "in the water" : has("hint-ground") ? "on the ground" : undefined;
  if (signal) return ["There's a signal " + signal + ". Shall we follow it?", "I'd check that hint " + signal + " before we move on."];
  if (topic === "route") {
    if (has("tracked-point")) return ["Let's follow the point on your map. I'll keep an eye out along the way."];
    return [together + " I'm curious about " + detail + ".", "I'd like to stop and listen for " + detail + "."];
  }
  const view = has("indoors") ? "We're inside." : has("in-flight") ? "We're in the air." :
    scene?.conditions === "underwater" ? "I can feel the water all around me." :
    has("summit") ? "We're up on a mountain peak." : has("home-nearby") ? "We're close to home." :
    has("workbench-nearby") ? "There's a workbench nearby." :
    has("shallow-water") ? "I can see the shallows." : has("deep-water") ? "There's deep water here." :
    has("ground-rock") ? "There's a stretch of rock here." : has("ground-grass") ? "I see grass along this stretch." :
    has("ground-trail") ? "There's a trail right here." : has("ground-sand") ? "There's sand here." :
    has("ground-soil") ? "I can see bare earth." : undefined;
  if (view) return [view + " " + together, view + " What catches your eye?"];
}
