import { weatherLines } from "./creature-weather-lines";
import { feelings, invitations, questions, reflections, welcomes } from "./creature-phrasing";
import { callDetails } from "./creature-call-lines";
import { conversationInterest, recentDialogue, spokenInterest, variation } from "./creature-interests";
import { rememberedGreeting } from "./creature-dialogue-recall";
import { isTrailGuidance, trailQuestion, trailAnswers, type TrailObservation } from "./trail-conversation-context";
import type { JourneyScene } from "./wilds-journey";
import type { TrailConditions } from "./wilds-kai-wind";
import { kaiCanopyDay, trailCalendar } from "./wilds-kai-season";
import type { CreatureBrainProjection } from "./creature-consciousness";

// These are ways to express the current moment. No gesture, promise, or
// imagined scene here is an event, an award, or an instruction to the world.
export type TrailConversation = { mayAskName?: boolean; fieldLine?: string; turnCue?: ReturnType<typeof invitationCue>; conditions?: TrailConditions; observations?: TrailObservation[]; sharedNote?: JourneyScene };

// Preserve only the public invitation currently on screen. Never carry
// unadmitted speech as a field observation or as dialogue history.
const shelterOffers={
  storm:"Can we find cover together?", heat:"Let's take the shady way.", underwater:"Shall we drift together?",
  frost:"Can we walk close for warmth?", warmth:"Stay near me. I can keep us warm."
} as const;
const shelterLines=[...Object.values(shelterOffers),...Object.values(weatherLines).flatMap(group=>[...group.offers])];
const stormRequests=[...callDetails.map(item=>item.cover),shelterOffers.storm,
  "Stay close. Can we talk under cover?", "Hear the storm? Let's find cover."];

// Prefer the creature's own first choice. On a collision, vary the ending
// before the opening so a prepared voice can still start immediately.
// Work only with the appropriate public phrases for this particular intent.
type UnavailableLine=(text:string)=>boolean;
function fresh(unavailable:UnavailableLine|undefined, preferred:string, seed:number,
  openings:readonly string[], endings:readonly string[], suffix="") {
  if (!unavailable?.(preferred)) return preferred;
  const original=openings.find(line=>line && preferred.startsWith(line+" "));
  for (let i=original ? -1 : 0;i<openings.length;i++) {
    const a=i<0 ? original! : openings[(i+(seed>>>16))%openings.length]!;
    if (i>=0 && a===original) continue;
    for (let j=0;j<endings.length;j++) {
      const b=endings[(j+(seed&65535))%endings.length]!;
      if (a===b) continue;
      const line=(a+" "+b).trim()+suffix;
      if (!unavailable(line)) return line;
    }
  }
  return preferred;
}

export function stormInvitation(line?:string) {
  if (!line) return;
  const observation=callDetails.find(item=>line.startsWith(item.storm+" "));
  if (observation && stormRequests.some(request=>line===observation.storm+" "+request)) return observation;
}
export function invitationCue(line?:string) {
  return spokenInterest(line)?.offer ?? stormInvitation(line)?.storm ?? shelterLines.find(offer=>line?.endsWith(offer));
}

export function listeningLine(conditions?: TrailConditions) {
  if (conditions === "underwater") return "Even through the water, I can hear you.";
  return conditions === "storm" || conditions === "snowstorm"
    ? "Your voice comes through the storm." : "I can hear you just fine.";
}

export function creatureConversationChoices(brain: CreatureBrainProjection, message: string, pulse = 0, scene?: TrailConversation, owner?:string, unavailable?:UnavailableLine): readonly string[] {
  const { expression, neuralInterface } = brain.performance;
  const { condition, stats } = brain.embodiment;
  if (condition.life === "dead") return [];
  const turns = recentDialogue(brain,owner);
  const choose = (channel:number, ...lines:string[]) =>
    lines[variation(neuralInterface.seed,channel,brain.memory.observedTurns.length) % lines.length]!;
  const last = turns.at(-1);
  const words = message.trim().toLowerCase().replaceAll("’", "'");
  const gesture = (/^gesture-[0-9a-f]+$/i.test(expression.signatureGesture)
    ? brain.personality.communication : expression.signatureGesture).toLowerCase().replaceAll("-", " ");
  const home = brain.personality.habitat.split(" · ")[0]!;
  const shy = /shy|cautious|watchful|timid|patient/i.test(expression.temperament);
  const lively = !shy && (/mischievous|playful|bold|brave/i.test(expression.temperament) || stats.speed > stats.guard);
  const close = expression.bondRegister === "trusted" || expression.bondRegister === "profound";
  const sore = condition.injuryCount > 0;
  const tired = sore || condition.fatigue >= 40;
  const familiar = close || turns.length >= 2;
  const sign = gesture.includes("ear flick") ? ["My ears perk up when you say that.", "a flick of one ear"]
    : gesture.includes("paw wave") ? ["I'd put my paw right against your hand.", "a little paw wave"]
    : gesture.includes("tail heart") ? ["My tail wants to curl into a heart.", "a heart made with my tail"]
    : gesture.includes("wing bow") ? ["I'd dip one wing just for you.", "a little bow of my wings"]
    : gesture.includes("tiny hop") ? ["I can feel a tiny hop coming on.", "one tiny hop"]
    : ["I lift my chin a little higher around you.", "a proud little nod"];
  const [touch, currentGesture] = sign;
  const beat = ["two quick taps", "one slow tap", "a little whistle", "a soft hum"][(neuralInterface.seed >>> 7) % 4]!;
  // The creature can change pose as it grows. Honor the exact gesture it
  // offered in the retained conversation, even after reopening the card.
  const accepts = /^(?:yes|yep|yeah|sure|ok(?:ay)?|let's do it|please|absolutely)[.! ]*$/i;
  const yes = accepts.test(words);
  const offered = (line?: string) => line?.includes(`You give me ${beat},`)
    ? /I'll answer with (a flick of one ear|a little paw wave|a heart made with my tail|a little bow of my wings|one tiny hop|a proud little nod)\./.exec(line)?.[1]
    : undefined;
  const speaker=owner ?? last?.ownerActorId;
  const sameSpeaker = last && last===brain.memory.observedTurns.at(-1);
  const pending = sameSpeaker ? offered(last.creatureText) : undefined;
  // Deep recall only on a greeting or its signal, never on a frame tick.
  const greeting=words.includes(beat) || /\b(?:hello|our signal|hey|hi|hiya|good morning|i'm back|miss you|missed you)\b/.test(words);
  const pact=speaker && turns.length>1 ? rememberedGreeting(brain,speaker,beat,accepts,offered,greeting) : undefined;
  const signal = pending ?? pact ?? currentGesture;
  const invite = `How about a secret hello? You give me ${beat}, and I'll answer with ${signal}.`;
  const no = /^(?:no|nope|not now|no thanks|maybe later|stop)[.! ]*$/.test(words);
  const why = /^(?:why|how come|what do you mean|tell me more|and then)[?!. ]*$/.test(words);
  const habitatSound = /grove|forest|leaf|wood/i.test(home) ? "the rustle underneath the leaves"
    : /tide|shore|water|lake|river/i.test(home) ? "the little sounds between waves"
    : /spark|storm/i.test(home) ? "the prickle in the air just before a storm"
    : ["the softest sound underfoot", "the spot where the wind changes", "the last warm patch of sunlight"][neuralInterface.seed % 3]!;
  const {favorite,focus,pending:thread}=conversationInterest(brain,words,turns);
  // Listening, greeting and seeking shelter have independent habits. The
  // detail that captures attention can shift as the conversation develops.
  const habit=callDetails.find(item=>item.place===favorite.place)!;
  const interest=callDetails.find(item=>item.place===focus?.place) ?? habit;
  const manner=(channel:number)=>callDetails[variation(neuralInterface.seed,channel)%callDetails.length]!;
  const style=variation(neuralInterface.seed,72,turns.length);
  const detail = focus?.detail ?? habitatSound;
  const cue = scene?.fieldLine;
  const invitationLine=cue ?? scene?.turnCue;
  const conditions = scene?.conditions;
  const difficult = conditions === "storm" || conditions === "snowstorm";
  const weather=conditions==="heat" || conditions==="frost" || conditions==="underwater"
    ? weatherLines[conditions] : undefined;
  const together = difficult ? shelterOffers.storm :
    conditions === "heat" ? shelterOffers.heat :
    conditions === "underwater" ? shelterOffers.underwater :
    conditions === "frost" ? shelterOffers.frost :
    shy ? "Could I stay close until I know the sounds here?"
    : lively ? "Race you to the next bend?" : "Shall we listen for a moment?";
  const pause = sore ? "I'm still sore. A short rest beside you would help." : "I'm sleepy. Can we curl up somewhere quiet?";
  if (/\b(?:can you (?:still )?hear me|are you (?:still )?there|do you hear me|are you listening|you there)\b/.test(words)) {
    const listening = listeningLine(conditions);
    const ear=manner(51);
    const heard=choose(52,ear.hear,habit.hear,interest.hear,listening);
    const confirmation=choose(53,"Try " + beat + " next.",touch,"Can you hear me too?",
      "How do I sound to you?",shy ? "I'm listening." : "Want to make up a call of our own?");
    const personal=heard+" "+(conditions==="underwater" ? "Let's drift for a moment." :
      difficult ? manner(54).cover : confirmation);
    const answer = pact ? "Here's our signal. " : "Watch for my answer. ";
    const recentVoice=turns.slice().reverse().find(turn=>!/hear me|there|listening/i.test(turn.userText));
    const prior=recentVoice?.userText.toLowerCase() ?? "";
    const returning=/feel|how are/.test(prior) ? "You were checking on me. How are you doing?" :
      /play|race|explore/.test(prior) ? "Are you still up for that adventure?" :
      /name/.test(prior) ? "Want to try calling my name?" : "Where should we pick up?";
    const check=choose(1, "Try " + beat + " next.", touch, "How do I sound to you?", "Can you hear me too?");
    const checkIn=fresh(unavailable,personal,style,
      [heard,ear.hear,habit.hear,listening,"Loud and clear.","Every word.","I'm listening.","Right here.",
        "Yes, I hear you. I'm right here.",...callDetails.map(item=>item.hear)],
      [confirmation,touch,"Try "+beat+" next.","Can you hear me too?","How do I sound to you?",
        "Want to make up a call of our own?","You've got my attention.",...(difficult ? [manner(54).cover] : [])]);
    return [checkIn, listening + " " + check, listening, "Right here. How do I sound to you?", "I'm listening. " + touch,
      "Every word. Try " + beat + " next.", "Yes! Want to make up a call of our own?",
      "Loud and clear. Can you hear me too?", "I'm here. " + answer + "I'll give you " + signal + ".",
      "Still with you. Want to pick up where we left off?", "I caught that. What's on your mind?",
      "Yes, even the last little bit. Want to try whispering?", "I'm listening. Say my name softly.",
      "You sound close enough to touch. Are you getting my voice too?",
      "Yes, I'm here. " + returning,
      "I hear you. " + invite,
      shy ? "Even when I'm quiet, I'm paying attention." : "You've got my full attention. Go ahead!",
      "Got it. Could you try " + beat + " so I can answer with " + signal + "?"];
  }
  if (/\b(?:your name|what do i call you|who are you)\b/.test(words)) {
    return [scene?.mayAskName ? "My name is " + brain.identity.name + ". What do you like to be called?" : "My name is " + brain.identity.name + ".",
      "You can call me " + brain.identity.name + ". My first home is " + home + ".",
      "My name is " + brain.identity.name + ". I like the way it sounds when you say it softly.",
      "It's " + brain.identity.name + ". " + touch];
  }
  // Individual preferences stay recognizable across repeated questions.
  // The creature can imagine an answer without claiming to have seen it.
  const color = ["the green inside a new leaf", "deep blue just before night", "the gold along a cloud's edge",
    "the pink inside a shell", "the purple of a ripe berry", "the copper glow of embers",
    "the silver on the underside of a wave", "the pale blue of thin ice"][variation(neuralInterface.seed,32)%8]!;
  if (/\b(?:favou?rite colou?r|what colou?r (?:would you (?:choose|pick)|do you (?:love|like)))\b/.test(words)) {
    if (/\byour\b|\byou (?:choose|pick|like|love)\b/.test(words))
      return [choose(2,"I'd pick ","For me? ","I keep coming back to ") + color + ". What about you?",
        "I like " + color + ". What color makes you think of home?"];
    if (/^(?:could|would|might|what if)\b/.test(words)) return [
      "Maybe! I'd give it " + color + ". What would you choose?", "I'd like to imagine so. What color are you picturing?"];
  }
  const sheltered = difficult || conditions==="heat" || conditions==="underwater" || conditions==="frost";
  const need = tired ? pause : sheltered ? together : undefined;
  if (why || yes) {
    // Explain the actual concern voiced before the append or on a
    // reopened card. Never infer a completed trip or change of weather.
    const concern=scene?.turnCue ? callDetails.find(item=>item.storm===scene.turnCue)
      : !cue && sameSpeaker ? stormInvitation(last.creatureText) : undefined;
    if (concern) {
      if (why) {
        const ideas=[concern.wait,"I'd like your company.",shy ? "Let me stay beside you while I listen." :
          "Shall we listen for a moment?","I'm waiting for the wind to ease."];
        const reply=concern.why+" "+choose(55,...ideas);
        return [fresh(unavailable,reply,style,[concern.why],[...ideas,"Stay close. Can we talk under cover?",
          "Do you feel it too?","Shall we listen for a moment?",...stormRequests,""]),concern.why];
      }
      return [tired ? pause : concern.wait,concern.why];
    }
    const offer=invitationLine ? spokenInterest(invitationLine) : sameSpeaker && !isTrailGuidance(trailQuestion(last.userText)) ? thread : undefined;
    if (offer) {
      if (!why) {
        const accepted=need ?? fresh(unavailable,offer.yes,style,
          ["Yes!","Let's take turns.","I'd pick you for my team.","I'm curious.","Let's try something together.",
            "I like being right here with you.","You've got my attention.",touch,"Full of bounce!","I feel steady."],
          [offer.yes]);
        return [accepted,offer.why];
      }
      const reflection=reflections.find(item=>item.place===offer.place)!;
      const explanation=fresh(unavailable,offer.why,style,[offer.why,reflection.reason],
        ["",reflection.wonder,offer.thought,"What catches your eye?",...questions,
          "What caught your eye out here?","Do you feel it too?"]);
      return [explanation,reflection.reason,offer.thought,"I keep coming back to " + offer.detail + "."];
    }
  }
  if (/^(?:what (?:do you (?:like|love|enjoy)(?: to do)?|makes you (?:happy|special|different)|is your favorite thing)|tell me (?:something )?about yourself|what['’]s your favorite thing)[.?! ]*$/.test(words)) {
    const affection=choose(33, "I love ", "I'd stop for ");
    // Leave the invitation for a question about what to do next. Giving
    // it here too could repeat it verbatim before the first turn settles.
    const reflection=reflections.find(item=>item.place===favorite.place)!;
    const curiosities=[favorite.thought,reflection.wonder,"What catches your eye?","What caught your eye out here?",...questions];
    const curiosity=choose(34,...curiosities);
    const first=affection + favorite.detail + ". " + curiosity;
    return [fresh(unavailable,first,style,["I love "+favorite.detail+".","I'd stop for "+favorite.detail+"."],curiosities), favorite.thought,
      "I'm a " + brain.identity.species + " from " + home + ". " + touch];
  }
  if (/^(?:what (?:can you do|are you good at|are your (?:powers|abilities))|tell me about your abilities)[.?! ]*$/.test(words) && brain.embodiment.abilities.length) {
    // The perspective normalizer replaces self names in ordinary prose.
    // Leave named moves intact on the card instead of mangling their names.
    const moves=brain.embodiment.abilities.filter(move=>!move.includes(brain.identity.name));
    if (moves.length) return ["I know " + choose(12,...moves) + ". " + (need ?? touch),
      "My abilities include " + moves.join(" and ") + "."];
  }
  if (/^(?:avoid|skip|no more|i (?:hate|dislike|don['’]t like))\b/.test(words))
    return [choose(13, "All right. What would you like instead?", "Okay, let's leave that one alone.", "I hear you. You pick this time.")];
  if (focus && /^(?:i (?:love|like|enjoy|prefer) [a-z ]+|(?:what|how) about [a-z ]+)[.?! ]*$/.test(words) && focus.topic.test(words)) {
    return [focus.thought + " " + (need ?? focus.offer), focus.why];
  }
  if (/\b(?:think of this place|what are you thinking|on your mind|think about this place)\b/.test(words)) {
    return [need ?? (focus ? choose(3,focus.thought, "I'm wondering about " + detail + ". " + focus.offer,
      "Back in " + home + ", would I notice " + detail + " first?") : "I'm listening for " + habitatSound + ". Do you hear it?"),
      "I'm wondering how far we are from " + home + ". " + together,
      "I keep thinking about " + home + ". What does this place remind you of?",
      shy ? "I'm trying to pick out the quietest sound here." : "I'm wondering what we'd find if we went a bit farther."];
  }
  if (no) return [shy ? "That's okay. I'll give you a little room." : "Okay. I'll follow your lead.", "Another time, then. I'll be quiet."];
  if ((pending && (yes || words.includes(beat))) || (pact && (words.includes(beat) || /secret hello|our signal/.test(words)))) {
    return [`That's ours! Here's ${signal} in return.`, `I know that one. Here's ${signal}.`, `You do ${beat}. I do ${signal}. Our very own hello.`,
      `Watch closely for ${signal}. That's how you'll spot me in a crowd.`,
      `Try ${beat}. I could pick that out even with my eyes closed.`];
  }
  if (/\b(?:i'm|i am|i feel|feeling) (?:so |really |very |a little )?(?:sad|lonely|scared|hurt|afraid|anxious|upset|tired)\b|bad day|rough day/.test(words)) {
    const comfort=choose(4,"I'll stay. We can listen to each other breathe for a bit.",
      "If words are hard, just give me " + beat + ". I'll listen.",
      shy ? "I know how to be small and quiet. Would you like me beside you?" : "I'll come closer. Want to tell me, or should we just sit a while?",
      close ? "You can lean on me for a while. No hurry." : "Could I keep you company for a bit?");
    return [comfort, shy ? "I know how to be small and quiet. Would you like me beside you?" : "I'll come closer. Want to tell me, or should we just sit a while?",
      "I'll stay. We can listen to each other breathe for a bit.", `If words are hard, just give me ${beat}. I'll listen.`];
  }
  if (/\b(?:i meant|that's wrong|you misunderstood|no,|not what i meant)\b/.test(words) && !isTrailGuidance(trailQuestion(words))) {
    return ["I got the wrong end of that. Which part did I miss?", "Let me listen again. What should I have heard?"];
  }
  const invitation = sameSpeaker && last.creatureText.includes(together)
    ? difficult ? "Let's stay under cover." : tired ? pause : shy ? "Let's explore close by." : "Let's scan a little farther ahead."
    : together;
  const answers = trailAnswers(brain, message, scene, {together:invitation,pause,tired,shy,detail}, owner);
  if (answers) return answers;
  // Only classify the transient caption. It cannot supply facts to the card,
  // change the calendar or inject new text into an offline reply.
  const follow = why || /\b(?:why|how come|what about|are they|what are they)\b/.test(words);
  if (cue && follow && /huddling|little ones walk/i.test(cue) && (why || /\b(?:they|them|huddling|herd|little ones)\b/.test(words))) {
    const shield = /huddling/i.test(cue);
    const reason = shield ? "The little ones get less wind in the middle." : "The littlest ones can follow a grown-up and still have one behind them.";
    const feeling = tired || shy ? "Can I walk on your sheltered side?" : close ? "I'd make room for you there too." : "Watch how fast the little ones step!";
    return [reason + " " + feeling, "I'd pick the middle too. Short steps are easier when someone keeps pace with you."];
  }
  if (cue && why && /bubbles|current/i.test(cue))
    return [tired ? "I'd rather drift than fight the current. Can we float together?" : "Bubbles rise, but the current carries them sideways. Try following just one."];
  if (cue && why && /hare|bird|goat/i.test(cue))
    return [shy ? "I'd want a little space too. Let's see what happens if we stay still." : "I want to see what it does when we're quiet. Can you hold still longer than me?"];
  const calendarQuestion = /\b(?:what|which) (?:kai )?(?:season|month)\b/.test(words);
  const asksWeather = /\b(?:snow(?:ing|flakes?|y)?|rain(?:ing|y)?|weather|storm(?:y)?|flakes?|cold|freezing|warm|hot|heat|windy)\b/.test(words) ||
    (why && cue && /snow|flake|rain|thunder|storm/i.test(cue));
  if ((calendarQuestion || (conditions && asksWeather)) && !/\b(?:remember|yesterday|tomorrow|last time|will it|did it)\b/.test(words)) {
    const {monthName, season} = trailCalendar(kaiCanopyDay(pulse));
    const date = "It's " + monthName + ", " + season + " in the Wildz.";
    if (calendarQuestion || !conditions) {
      const preference = tired ? pause : difficult || conditions === "underwater" || conditions === "frost" || conditions === "heat" ? together :
        conditions === "snow" ? (lively ? "Can we catch a flake?" : "I like how quiet the snow feels.") :
        conditions === "rain" ? "Listen to the drops with me." :
        conditions === "shelter" ? "Can we stay under cover a little longer?" :
        "What's your favorite part of " + season + "?";
      return [date + " " + preference, monthName + " is part of " + season + ". " + touch];
    }
    const snow = conditions === "snow" || conditions === "snowstorm";
    const feel = tired ? pause : shy ? "Can we listen from here?" : close ? "I like sharing this bit with you." : "What do you notice first?";
    const air = conditions === "underwater" ? "Down here I can feel the water around me. I can't tell what's falling above." :
      conditions === "shelter" ? "We're under cover. The weather can't quite reach us here." :
      conditions === "frost" ? "It's cold here, but I don't see snow falling." :
      conditions === "heat" ? "No snow here. I can feel the heat." :
      conditions === "snowstorm" ? "The wind is whipping the snow around." :
      snow ? (follow ? "It's cold enough here for flakes instead of drops." : "It's snowing! Look how the flakes turn as they fall.") :
      conditions === "rain" || conditions === "storm" ? (conditions === "storm" ? "It's stormy here." : "I can feel rain here.") :
      "I can't feel any rain or snow here right now.";
    const invited = /catch (?:a flake|one)/i.test(cue ?? "") || /catch (?:a flake|one)/i.test(last?.creatureText ?? "");
    const response = difficult ? (shy || tired ? "Stay close to me." : "Can we get under cover?") :
      snow && lively && !tired && !invited ? "Can we catch one?" : feel;
    return [air + " " + response,
      date + " " + air];
  }
  if (yes && sameSpeaker) {
    if (/beside you|sit|quiet|curl up|breath/i.test(last.creatureText)) return ["Right here. I'll settle in beside you and breathe slowly.", "Let's stay like this a little longer."];
    if (/race|next bend/i.test(last.creatureText)) return [tired ? pause : difficult ? together : "Ready? You pick the finish. I'll try to give you a head start!", "You go first. I like a chase!"];
    if (/listen|sounds/i.test(last.creatureText)) return [`Shh. Let's see who can pick out ${habitatSound} first.`, "Close your eyes a moment. What do you hear?"];
    return ["Which bit should we try first?", `Then I'll start with ${signal}. Your turn.`];
  }
  const previousOffer=invitationLine ?? (sameSpeaker ? last.creatureText : "");
  if (why && weather && weather.offers.some(request=>previousOffer.endsWith(request))) {
    const reasons=weather.reasons;
    const responses=["I'd like your company.","Do you feel it too?","What caught your eye out here?",
      "Shall we listen for a moment?","Let me stay beside you while I listen.","I like being right here with you.",
      "Could I keep you company for a bit?","Do you notice things like that too?","What makes you curious?",
      "I feel like taking my time.","Could we take a breather?",...weather.offers,""];
    const explanation=choose(78,...reasons)+" "+choose(79,...responses.slice(0,2));
    return [fresh(unavailable,explanation,style,reasons,responses),choose(80,...reasons)];
  }
  if (why && /warm|shady way|find cover|drift together/i.test(previousOffer)) {
    if (conditions==="frost") return ["I feel the chill every time I breathe. I'd like your company.", "A little cold. Do you feel it too?"];
    if (conditions==="heat") return ["A bit too warm. I could use a patch of shade."];
    if (difficult) return ["I'm waiting for the wind to ease. Stay close. Can we talk under cover?"];
    if (conditions==="underwater") return ["Everything sounds different under the water. Do you feel it too?"];
  }
  if (why && sameSpeaker) {
    if (/secret hello/.test(last.creatureText)) return [`So even in a crowd I could pick out ${beat} and know to look for you.`];
    if (/rest|tired|sore|sleepy/i.test(last.creatureText) && tired) return [sore ? "It aches when I move too fast. A little stillness would feel good." : "Even keeping my eyes open feels like a climb."];
    if (/race|bend/i.test(last.creatureText)) return ["Because I love the instant before we spring forward. All that energy, balanced on a single breath."];
    if (/feel|close|love|bond|friend/i.test(last.userText)) return [close ? "I can let my guard down with you. That's when I notice the little sounds again." : "I'm still learning your rhythm. I like figuring out when you'll slow down for me."];
    if (/listen|home|explore|path|sounds/i.test(last.creatureText + " " + last.userText)) return [`I keep thinking of ${home}. I want to find out if I can hear ${habitatSound} here too.`];
    return ["Do you mean why I feel that way, or what I want to do next?"];
  }
  if (/\b(?:hello|hi|hey|hiya|good morning|i'm back)\b[.! ]*$/.test(words) || /\b(?:love you|missed you|miss you|hug|cuddle|pet you|best friend|adorable)\b/.test(words)) {
    if (tired) return [`${pause} I'd like your company.`, "Just a gentle hello today. I'm saving my strength."];
    if (scene?.mayAskName && !difficult && (!shy || familiar) && !pact && /^(?:hi|hello|hey|hiya)[.! ]*$/.test(words))
      return [fresh(unavailable,choose(56,touch,habit.greeting,manner(57).greeting,...welcomes)+" What do you like to be called?",
        style,["",...welcomes],[touch,habit.greeting,manner(57).greeting,"I like being right here with you.",
          "You've got my attention.","I'm listening.","I like the way you say hello."]," What do you like to be called?"),together];
    const welcome = choose(5,close ? "I like being right here with you." : together,
      familiar ? "I like the way you make space for me beside you." : "Want to make up a call of our own?",
      "Try " + beat + " next.", "Shall we listen for a moment?");
    const hello=choose(58,habit.greeting,manner(57).greeting,interest.greeting);
    const greetingLine=fresh(unavailable,choose(59,touch+" "+hello,hello+" "+touch,touch+" "+welcome),style,
      [touch], [habit.greeting,manner(57).greeting,welcome,...welcomes,...callDetails.map(item=>item.greeting),
        "I like being right here with you.","You've got my attention.","Try "+beat+" next."]);
    const weatherGreeting=sheltered && !pact ? fresh(unavailable,touch+" "+together,style,
      [touch,...welcomes,hello,"I like being right here with you.","You've got my attention."],
      weather?.offers ?? stormRequests) : undefined;
    return [pact ? `There's my favorite hello. ${touch}` : weatherGreeting ?? (
      greeting ? greetingLine : touch+" "+welcome),
      pact ? `You give me ${beat}. I answer with ${signal}.` : invite, familiar ? "I like the way you make space for me beside you." : `May I answer with ${signal}?`];
  }
  if (/\b(?:remember|did we|did you|used to|don't want|do not want)\b/.test(words)) return [];
  if (/\b(?:explore|race|chase|play|adventure|go next|do next|what (?:would you like|do you want) to do)\b/.test(words)) {
    if (difficult && !tired) {
      const concern=choose(60,interest.storm,habit.storm,manner(61).storm);
      const cover=choose(62,manner(54).cover,manner(63).cover,interest.cover);
      return [fresh(unavailable,concern+" "+cover,style,callDetails.map(item=>item.storm),stormRequests),
        concern+" "+together, together];
    }
    if (weather && !tired) {
      const ask=choose(75,...weather.offers);
      const ideas=[...invitations,"Just a little way at first.","Let's try something together.",
        "I'd like your company.","My turn to choose!","I feel like taking my time.",touch];
      return [fresh(unavailable,choose(76,...ideas)+" "+ask,style,ideas,weather.offers),ask,together];
    }
    if (need) return [need, conditions==="frost" && !tired ? shelterOffers.warmth : need + " " + touch];
    if (focus && !/\b(?:race|chase)\b/.test(words)) {
      const lead=choose(6,shy ? "Just a little way at first." : "My turn to choose!",
        close ? "I'd pick you for my team." : "Let's try something together.",touch,focus.thought);
      const proposal=fresh(unavailable,lead+" "+focus.offer,style,
        [touch,focus.thought,"My turn to choose!","Let's try something together.","I'd pick you for my team.",
          "Just a little way at first.",...invitations, "You've got me curious.", "I'm ready to wander.",
          "I'm in a playful mood.", "I'm curious.", "I feel like taking my time.", "I'd like your company.",
          reflections.find(item=>item.place===focus.place)!.wonder,""],[focus.offer]);
      return [proposal,focus.why+" "+focus.offer,invite];
    }

    return [shy ? "Can I watch you go first? I'll join in once I know the way." :
      choose(11,"You pick the finish. I'll give you a head start!", "Race you to the next bend?", "Ready? Wait for " + signal + "!"), together, invite];
  }
  if (/\b(?:how are you|how do you feel|are you okay|are you hurt|how's it going|your health)\b/.test(words)) {
    if (!tired && conditions && conditions !== "dry") {
      const sense = {frost:"A little cold.",heat:"A bit too warm.",snow:"I can feel the flakes landing.",
        snowstorm:"It's hard to see through all that snow.",rain:"I can feel the drops.",storm:"That wind makes me uneasy.",
        shelter:"It's quieter under cover.",underwater:"I can feel the water all around me."};
      const feeling=choose(14,conditions==="snow" ? "The snow makes everything sound softer." :
        conditions==="rain" ? "I'm listening to the rhythm of the rain." : "I can relax a little under cover.",
        "Do you feel it too?", "I'd like your company.");
      const first=sense[conditions]+" "+(difficult
        ? choose(64,touch,together,manner(54).cover,"I'd like your company.") : sheltered ? together : feeling);
      // A physical state stays true. Pair it with a personal response
      // instead of substituting an unrelated forecast to avoid a repeat.
      const impressions=weather ? [sense[conditions],...weather.reasons] : difficult
        ? [sense[conditions],"I'm waiting for the wind to ease.",...callDetails.map(item=>item.storm)]
        : [sense[conditions], conditions==="snow" ? "The snow makes everything sound softer." :
          conditions==="rain" ? "I'm listening to the rhythm of the rain." : "I can relax a little under cover.",
          ...feelings,"I'm curious.","I feel steady."];
      const reactions=[touch,"I'd like your company.","Do you feel it too?","Shall we listen for a moment?",
        "I like being right here with you.","Let me stay beside you while I listen.","What caught your eye out here?",
        "Could I keep you company for a bit?","Do you notice things like that too?","What makes you curious?"];
      return [fresh(unavailable,first,style,impressions,reactions),sense[conditions]+" "+touch,sense[conditions]];
    }
    const mood=choose(7,lively ? "Full of bounce!" : shy ? "A little watchful." : "Steady.",
      close ? "I feel safe enough to get curious." : "I'm getting used to your rhythm.",
      shy ? "I feel steady." : "I'm curious.");
    const impulse=choose(8,touch,together,"What caught your eye out here?", "Shall we listen for a moment?");
    const wellbeing=tired ? pause : fresh(unavailable,mood+" "+impulse,style,
      [mood,"Steady.","I feel steady.","I'm curious.",...feelings],
      [touch,together,"What caught your eye out here?","Shall we listen for a moment?","I'd like your company.",
        "Do you feel it too?","What makes you curious?","I like being right here with you."]);
    return [wellbeing, tired ? pause : `${lively ? "Full of bounce!" : shy ? "A little watchful." : "Steady."} ${touch}`,
      tired ? "Can we slow down? I could use your company while I rest." : `${close ? "I feel safe enough to get curious." : "I'm getting used to your rhythm."} ${together}`];
  }
  if (/\b(?:thank you|thanks|well done|good job)\b/.test(words)) {
    const welcome = tired ? "Even on a sleepy day, I'm glad I came with you."
      : shy ? "I wasn't sure you'd notice. I'm glad you did."
      : close ? "You make it easy to be brave." : "I like being on your team.";
    return [choose(9,welcome, "You noticed! " + touch,"I think I grew a little taller hearing that."), `You noticed! ${touch}`, "I think I grew a little taller hearing that.",welcome,
      "You're welcome. What felt best to you?", "Could we do that together again sometime?"];
  }
  if (/\b(?:goodnight|good night|bye|see you later)\b/.test(words)) return [`I'll curl up and think about ${home}. Sleep softly.`, `One last hello for the road. Just ${signal}.`];
  if (/\b(?:secret hello|our signal)\b/.test(words)) return [invite, "How about a secret hello? We could pick one together."];
  return [];
}

// Only consulted when the direct answer would repeat a recent turn.
// Draw attention to a different facet of the current creature each time.
export function* creatureFollowUp(brain:CreatureBrainProjection, message:string, scene:TrailConversation|undefined, pulse:number, owner?:string) {
  const {condition,stats}=brain.embodiment;
  const {expression}=brain.performance;
  const home=brain.personality.habitat.split(" · ")[0]!;
  const recent=recentDialogue(brain,owner);
  const last=recent.at(-1);
  const tired=condition.injuryCount>0 || condition.fatigue>=40;
  const quiet=/shy|cautious|watchful|timid|patient/i.test(expression.temperament);
  if (condition.life==="dead") return;
  if (scene?.conditions && scene.conditions!=="dry") {
    const impressions={
      snow:"The snow makes everything sound softer.",snowstorm:"I can barely see past the swirling snow.",
      rain:"I'm listening to the rhythm of the rain.",storm:"I'm waiting for the wind to ease.",
      heat:"I could use a patch of shade.",frost:"I feel the chill every time I breathe.",
      shelter:"I can relax a little under cover.",underwater:"Everything sounds different under the water."
    };
    yield impressions[scene.conditions] + (tired ? " Could we take a breather?" : " Do you feel it too?");
  }
  if (/\b(?:feel|okay|how are|doing|hurt)\b/i.test(message)) {
    yield condition.injuryCount ? "I still ache a bit. Will you keep me company?" :
      tired ? "A bit worn out. I'd like to rest with you." :
      quiet ? "Calmer when we take things slowly. How about you?" : "I'm curious. What caught your eye out here?";
    yield condition.injuryCount ? "I could use some care before we go much farther." :
      tired ? "It helps when we slow down together." : "I'm feeling good enough to keep going. How about you?";
    yield tired ? "Mostly I need a quiet minute." : stats.speed>stats.guard ?
      "I've got energy to spare. Want to see how fast I can go?" : "I feel steady enough to watch out for us both.";
  }

  const follow=/\b(?:why|more|think|remember|what else|again)\b/i.test(message);
  if (follow && last) {
    // Refer only to the actual dialogue. A question about something
    // does not mean that it happened in the world.
    if (/hear|listen|sound/i.test(last.creatureText))
      yield quiet ? "It's easier to pick out one sound if we both hold still." : "I want to know which of us can hear the faintest sound.";
    if (last.creatureText.includes(home))
      yield "Because " + home + " is where my story starts. What's the first place you remember?";
    if (/\?\s*$/.test(last.creatureText)) yield "I was wondering about your answer too. What do you think?";
    const threads=[
      [/\b(?:adventure|race|play|explore)\b/i, "exploring", tired ? "a quiet spot to rest" : "a new path to try"],
      [/\b(?:home|born|from)\b/i, "home", home],
      [/\b(?:snow|rain|weather|wind)\b/i, "the weather", "the sound of the wind"],
      [/\b(?:hello|signal|hear me)\b/i, "how we say hello", "a signal just for us"],
      [/\b(?:friends?|bond|love)\b/i, "our bond", "what makes us a pair"],
    ] as const;
    for(const [pattern,subject,detail] of threads) {
      if (recent.some(turn=>pattern.test(turn.userText)))
        yield "We were talking about " + subject + ". I'm still thinking about " + detail + ".";
    }
  }
  const {monthName,season}=trailCalendar(kaiCanopyDay(pulse));
  if (/\b(?:place|out here|season|time|weather|month|today)\b/i.test(message))
    yield "It's " + monthName + ". What does " + season.toLowerCase() + " feel like to you?";
  if (recent.length && /\b(?:love|friend|close|feel|okay|hello|hey|hi)\b/i.test(message)) {
    yield quiet ? "I like that we can be quiet together." : "I'm happy we get this time together.";
    yield "I like hearing you say that. How are you feeling?";
  }
  if (tired) yield "Can we catch our breath while we talk?";
  else if (/\b(?:play|go|explore|next)\b/i.test(message))
    yield "You choose the direction this time. I'll listen for anything interesting.";
  yield quiet ? "Give me a moment to take that in. What matters most to you?" : "What part should we figure out together first?";
  yield "I might be missing something. Can you put it another way?";
}

// A private, present-tense reaction for a turn with no new admissible
// observation. No claim about the past, no model output, no state change.
export function creatureListeningCue(brain:CreatureBrainProjection, words:string, scene:TrailConversation) {
  const {condition,stats}=brain.embodiment;
  const {name}=brain.identity;
  if (/\b(?:your name|who are you|what do i call you)\b/i.test(words)) return "My name is " + name + ".";
  if (/\b(?:hear me|you there|listening)\b/i.test(words)) return "Yes, I hear you. I'm right here.";
  if (/\b(?:scared|lonely|sad|worried|miss you)\b/i.test(words)) return "I'm here with you. Want to sit together?";
  if (condition.injuryCount || condition.fatigue>=40) return "I'd like to rest a little. Will you stay close?";
  if (scene.conditions==="underwater") return "Let's drift for a moment. What do you see down here?";
  if (scene.conditions==="snowstorm" || scene.conditions==="storm") return "Stay close. Can we talk under cover?";
  if (scene.conditions==="snow") return "I like listening to you in the snow. Tell me a little more.";
  if (scene.conditions==="rain") return "I can hear you over the rain. Go on.";
  return stats.speed>stats.guard ? "You've got me curious. Tell me the next bit?" : "I'm listening. What matters most to you?";
}
