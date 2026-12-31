import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import { worldDistance, type WorldPoint } from "./wilds-world-frame";
import { selectJourneyMemory, asksAboutJourney, isSummitMemory, sanitizeWildsJourney, journeyScene, type JourneyScene, type WildsJourneyMemory } from "./wilds-journey";
import type { CreatureBrainProjection } from "./creature-consciousness";
import type { TrailConversation } from "./creature-conversation";
import { variation } from "./creature-interests";
import { questions, reflections } from "./creature-phrasing";
import { interests } from "./creature-interest-lines";

// A small set of present observations, never an inventory, command or history.
// Keep the scene closed to user-provided labels and arbitrary model instructions.
const observations = [
  "in-flight", "indoors", "summit", "steep", "water", "bridge-site", "work-in-progress",
  "home-nearby", "workbench-nearby", "cache-nearby", "need-timber", "need-stone",
  "timber-nearby", "stone-nearby", "shelter-materials", "workbench-materials", "cache-materials",
  "bridge-materials", "climb-contact", "can-climb", "climber-in-pack", "needs-rest-to-climb",
  "ground-grass", "ground-sand", "ground-trail", "ground-soil", "ground-rock", "shallow-water", "deep-water",
  "fire-near", "fire-away", "torch-lit", "has-kindling", "hands-busy", "need-dry-ground", "searching",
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
  if (!/\b(?:remember|yesterday|last time|did we|we made|we built)\b/.test(words)) {
    if (/\b(?:how|can|could|let's|help|where|why|what|start|light|build|make|gather)\b.*\b(?:bonfire|camp ?fire|fire(?![ -](?:creature|type|companion|power|element|attack|ability))|kindling|torch|light a stick)\b/.test(words)) return "fire";
    if (/\b(?:what (?:should|can|do) (?:i|we) do first|where (?:do|should) (?:i|we) (?:begin|start)|how (?:do|can) (?:i|we) (?:begin|get started|play(?: wildz)?(?=[?!. ]*$))|first steps?)\b/.test(words)) return "first";
    if (/\b(?:how|where|can|could|let's|help)\b.*\b(?:(?:find|meet|discover|catch|look for|capture)\b.*\b(?:creatures?|companions?|wildz|friends?|another one)|scan|search for a signal)\b/.test(words)) return "discover";
  }
  if (asksAboutJourney(words)) return "travel";
  if (/\b(?:our first day|the day we met|when we first met)\b/.test(words)) return "beginning";
  if (/\b(?:while i was (?:gone|away|asleep)|since i left|while i slept)\b/.test(words)) return "away";
  if (/\b(?:what|where|should|could|can|let's|want to|how)\b.*\b(?:build|construct|set up camp|make a shelter)\b/.test(words)) return "build";
  if (/\b(?:why|how|can|can't|cannot|help)\b.*\b(?:climb|scale|up this (?:slope|mountain|hill))\b/.test(words)) return "climb";
  if (/\b(?:where (?:should|can|could|do|shall) we (?:go|head|explore)|what should we explore|where (?:to )?next)\b/.test(words)) return "route";
  if (/\b(?:what (?:can|do) you see|what's around us|where are we)\b/.test(words)) return "look";
}

export function isTrailGuidance(topic:ReturnType<typeof trailQuestion>) {
  return topic==="fire" || topic==="first" || topic==="discover";
}

// Resolve only short continuations of the current explorer's own thread.
// Re-sample the controls on each turn. Advice is never evidence of an action.
const continuation=/^(?:and then|what next|what now|now what|then what|how|how so|where is that|where's that|can we now|what about now)[?!. ]*$/i;
export function conversationTopic(message:string, brain:CreatureBrainProjection, owner?:string) {
  const direct=trailQuestion(message);
  if (direct || !owner || !continuation.test(message.trim())) return direct;
  const turns=brain.memory.observedTurns;
  for (let i=turns.length-1;i>=Math.max(0,turns.length-3);i--) {
    const turn=turns[i]!;
    if (turn.assetId!==brain.identity.assetId || !(turn.ownerActorId===owner || sameWildzPlayerCoordinate(turn.ownerActorId,owner))) return;
    const topic=trailQuestion(turn.userText);
    if (isTrailGuidance(topic)) return topic;
    if (topic || !continuation.test(turn.userText.trim())) return;
  }
}

// Journal coordinates are horizontal. They cannot identify an underground
// room, a point in flight or the same summit from the valley below.
// The preview and the submitted reply consult the same local journal.
// Only the kind enters the scene. Re-read on send in case the player moved.
export function previewJourneyKind(question:"travel"|"visit", words:string,
  memories:readonly WildsJourneyMemory[], id:string, position:WorldPoint, place?:string): JourneyScene | undefined {
  if (question==="visit") return sharedTrailNote(memories,id,position,place);
  const memory=selectJourneyMemory(memories,id,words,position);
  return memory ? journeyScene(memory) : undefined;
}

export function sharedTrailNote(memories:readonly WildsJourneyMemory[], id:string,
  position:WorldPoint, place?:string): JourneyScene | undefined {
  if (place !== "on land" && place !== "mountain summit") return;
  const match=sanitizeWildsJourney(memories).reverse().find(note => note.companionId === id
    && isSummitMemory(note) === (place === "mountain summit")
    && worldDistance(note.position,position) <= 8);
  return match && journeyScene(match);
}
const notes:Record<JourneyScene,string> = {
  river:"our River 31 win", higher:"our five calls in Higher or lower",
  lantern:"our hand of Lantern 21", circuit:"finishing a race together",
  met:"our first meeting", harvest:"gathering supplies together", built:"building together",
  discovered:"a discovery together", home:"resting at home", camp:"our campfire",
  summit:"our climb to the summit", "summit-rest":"resting together on the peak"
};

const stops:Record<JourneyScene,string> = {
  river:"We won at River 31 together.", higher:"You called five cards in Higher or lower!",
  lantern:"We played Lantern 21. You won that hand!", circuit:"We crossed the finish together.",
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
  voice:{together:string; pause:string; tired:boolean; shy:boolean; detail:string}, owner?:string) {
  const topic = conversationTopic(message,brain,owner);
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
  if (topic==="fire") {
    if (has("hands-busy")) return ["Free your hands first. Then open Trail lights in the Foraging Satchel.", "We'll need our hands free to work with fire."];
    if (has("torch-lit") && /torch|stick/i.test(message)) return ["Your torch is already lit. Keep it out of the water!", "Let's keep that flame dry. Swimming will put it out."];
    if (has("fire-away")) return ["Our bonfire's still burning. Choose Find bonfire in the Foraging Satchel.", "Let's head back to our fire. Trail lights can show you the way."];
    if (has("need-dry-ground") || wet || has("indoors") || has("in-flight")) return ["Let's find dry ground outside first. Then check Trail lights in the Foraging Satchel.", "We need a dry spot under the open sky for a bonfire."];
    if (has("fire-near")) return has("torch-lit") ? ["We're right beside our fire, and your torch is burning too.", "Keep that torch dry as we leave the flames behind."] :
      ["We're beside the bonfire. Choose Light a stick in the Foraging Satchel to carry a flame.", "Want a torch? Use Light a stick here by the flames."];
    if (has("has-kindling")) return ["We've got kindling! Choose Build bonfire in the Foraging Satchel.", "Find a clear patch and tap Build bonfire under Trail lights.", "Our sticks are ready. Open the satchel and build the fire on dry ground."];
    if (/^(?:and then|then what)[?!. ]*$/i.test(message.trim()))
      return ["Once you've gathered kindling, Build bonfire appears in its place. Then stand by the flames to light a stick.",
        "After the sticks come the flames. Want to carry a torch or stay by the fire?"];
    return ["Open the Foraging Satchel. Choose Gather kindling, then Build bonfire on dry ground.",
      "In the satchel, look under Trail lights for Gather kindling. We can keep our building wood.",
      "Let's gather fallen sticks from the satchel first. Then we can make a bonfire outside.",
      "Which part is tricky? Finding Trail lights or getting the bonfire to catch?",
      "Check the Foraging Satchel for Trail lights. The button changes once you collect the sticks.",
      "Can you see Gather kindling? If it's dim, check for dry footing and free both hands."];
  }
  if (topic==="first" || topic==="discover") {
    if (has("indoors")) return ["Let's step outside together. Tap the ground there to scan for a wild creature.", "We can search for another companion out in the open."];
    if (has("hint-air")) return ["Look up! Tap the signal in the air.", "See that sign above us? Touch it to see who's there."];
    if (has("hint-water")) return ["There's a signal in the water. Tap the cover there.", "Look for a hiding place in the water and touch it."];
    if (has("hint-ground")) return ["Something's hiding there! Tap the cover by the signal.", "Touch the hiding spot on the ground. I'll watch with you."];
    if (has("searching")) return ["Try tapping a different patch of ground. Watch for a warmer signal.", "Let's move a few steps and scan again. I'll stay close."];
    return [topic==="first" ? (shy ? "Let's take a few steps together. Tap the ground to scan for company." : "Let's find a friend! Tap the ground to scan for a wild creature.") :
      "Tap the terrain to scan. When a signal appears, check the hiding spot.",
      "Try touching an open patch of ground. If the trail is cold, move a few steps and try again.",
      "Watch the signal as we walk. Tap a new spot to see if we're getting warmer."];
  }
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
    if (has("searching")) return ["Let's move a little farther and scan a new spot. Watch for a warmer signal."];
    return [together + " I'm curious about " + detail + ".", "I'd like to stop and look for " + detail + "."];
  }
  const view = has("indoors") ? "We're inside." : has("in-flight") ? "We're in the air." :
    scene?.conditions === "underwater" ? "I can feel the water all around me." :
    has("summit") ? "We're up on a mountain peak." : has("home-nearby") ? "We're close to home." :
    has("workbench-nearby") ? "There's a workbench nearby." :
    has("shallow-water") ? "I can see the shallows." : has("deep-water") ? "There's deep water here." :
    has("ground-rock") ? "There's a stretch of rock here." : has("ground-grass") ? "I see grass along this stretch." :
    has("ground-trail") ? "There's a trail right here." : has("ground-sand") ? "There's sand here." :
    has("ground-soil") ? "I can see bare earth." : undefined;
  if (view) {
    // Repeated looks can exhaust the two usual answers before the terrain
    // changes. Keep the observed fact and vary the invitation. Each sentence
    // can use the companion's existing voice pack and normal reply admission.
    const offset = variation(brain.performance.neuralInterface.seed, 91, brain.memory.observedTurns.length);
    const answers: string[] = [];
    if (!brain.memory.observedTurns.at(-1)?.creatureText.startsWith(view)) answers.push(view + " " + together);
    const place = has("indoors") ? "cave" : has("in-flight") ? "mountain-pass" :
      has("shallow-water") || has("deep-water") || scene?.conditions === "underwater" ? "spring" :
      has("ground-rock") ? "ruin" : has("ground-grass") || has("ground-trail") || has("ground-sand") ? "hidden-valley" : undefined;
    const interest = interests.find(item => item.place === place);
    if (interest) {
      answers.push(view + " " + interest.thought);
      if (place === "hidden-valley") answers.push(view + " " + interest.offer);
    }
    answers.push(view + " What catches your eye?", view + " " + reflections.find(item=>item.place==="ruin")!.reason);
    for (let i=0; i<questions.length; i++) answers.push(view + " " + questions[(offset+i)%questions.length]);
    return answers;
  }
}
