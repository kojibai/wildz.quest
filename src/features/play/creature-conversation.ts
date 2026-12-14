import type { TrailConditions } from "./wilds-kai-wind";
import { kaiCanopyDay, trailCalendar } from "./wilds-kai-season";
import type { CreatureBrainProjection } from "./creature-consciousness";

// These are ways to express the current moment. No gesture, promise, or
// imagined scene here is an event, an award, or an instruction to the world.
export type TrailConversation = { fieldLine?: string; conditions?: TrailConditions };

export function creatureConversationChoices(brain: CreatureBrainProjection, message: string, pulse = 0, scene?: TrailConversation): readonly string[] {
  const { expression, neuralInterface } = brain.performance;
  const { condition, stats } = brain.embodiment;
  if (condition.life === "dead") return [];
  const turns = brain.memory.observedTurns;
  const last = turns.at(-1);
  const words = message.trim().toLowerCase().replaceAll("’", "'");
  const gesture = expression.signatureGesture.toLowerCase().replaceAll("-", " ");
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
  const recent = turns.slice(-16);
  const accepts = /^(?:yes|yep|yeah|sure|ok(?:ay)?|let's do it|please|absolutely)[.! ]*$/i;
  const yes = accepts.test(words);
  const offered = (line?: string) => line?.includes(`You give me ${beat},`)
    ? /I'll answer with (a flick of one ear|a little paw wave|a heart made with my tail|a little bow of my wings|one tiny hop|a proud little nod)\./.exec(line)?.[1]
    : undefined;
  const pending = offered(last?.creatureText);
  let pact: string | undefined;
  for (let i = recent.length - 1; i > 0; i--) {
    const answer = recent[i]!.userText.trim();
    if (!accepts.test(answer) && !answer.toLowerCase().includes(beat)) continue;
    pact = offered(recent[i-1]!.creatureText);
    if (pact) break;
  }
  const signal = pending ?? pact ?? currentGesture;
  const invite = `How about a secret hello? You give me ${beat}, and I'll answer with ${signal}.`;
  const no = /^(?:no|nope|not now|no thanks|maybe later|stop)[.! ]*$/.test(words);
  const why = /^(?:why|how come|what do you mean|tell me more|and then)[?!. ]*$/.test(words);
  const detail = /grove|forest|leaf|wood/i.test(home) ? "the rustle underneath the leaves"
    : /tide|shore|water|lake|river/i.test(home) ? "the little sounds between waves"
    : /spark|storm/i.test(home) ? "the prickle in the air just before a storm"
    : ["the softest sound underfoot", "the spot where the wind changes", "the last warm patch of sunlight"][neuralInterface.seed % 3]!;
  const cue = scene?.fieldLine;
  const conditions = scene?.conditions;
  const difficult = conditions === "storm" || conditions === "snowstorm";
  const together = difficult ? "Can we find cover together?" :
    conditions === "heat" ? "Let's take the shady way." :
    conditions === "underwater" ? "Shall we drift together?" :
    conditions === "frost" ? "Can we walk close for warmth?" :
    shy ? "Could I stay close until I know the sounds here?"
    : lively ? "Race you to the next bend?" : "Shall we listen for a moment?";
  const pause = sore ? "I'm still sore. A short rest beside you would help." : "I'm sleepy. Can we curl up somewhere quiet?";
  if (no) return [shy ? "That's okay. I'll give you a little room." : "Okay. I'll follow your lead.", "Another time, then. I'll be quiet."];
  if ((pending && (yes || words.includes(beat))) || (pact && (words.includes(beat) || /secret hello|our signal/.test(words)))) {
    return [`That's ours! Here's ${signal} in return.`, `I know that one. Here's ${signal}.`, `You do ${beat}. I do ${signal}. Our very own hello.`];
  }
  if (/\b(?:i'm|i am|i feel|feeling) (?:so |really |very |a little )?(?:sad|lonely|scared|hurt|afraid|anxious|upset|tired)\b|bad day|rough day/.test(words)) {
    return [shy ? "I know how to be small and quiet. Would you like me beside you?" : "I'll come closer. Want to tell me, or should we just sit a while?",
      "I'll stay. We can listen to each other breathe for a bit.", `If words are hard, just give me ${beat}. I'll listen.`];
  }
  if (/\b(?:i meant|that's wrong|you misunderstood|no,|not what i meant)\b/.test(words)) {
    return ["I got the wrong end of that. Which part did I miss?", "Let me listen again. What should I have heard?"];
  }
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
  if (yes && last) {
    if (/beside you|sit|quiet|curl up|breath/i.test(last.creatureText)) return ["Right here. I'll settle in beside you and breathe slowly.", "Let's stay like this a little longer."];
    if (/race|next bend/i.test(last.creatureText)) return [tired ? pause : difficult ? together : "Ready? You pick the finish. I'll try to give you a head start!", "You go first. I like a chase!"];
    if (/listen|sounds/i.test(last.creatureText)) return [`Shh. Let's see who can pick out ${detail} first.`, "Close your eyes a moment. What do you hear?"];
    return ["Which bit should we try first?", `Then I'll start with ${signal}. Your turn.`];
  }
  if (why && last) {
    if (/secret hello/.test(last.creatureText)) return [`So even in a crowd I could pick out ${beat} and know to look for you.`];
    if (/rest|tired|sore|sleepy/i.test(last.creatureText) && tired) return [sore ? "It aches when I move too fast. A little stillness would feel good." : "Even keeping my eyes open feels like a climb."];
    if (/race|bend/i.test(last.creatureText)) return ["Because I love the instant before we spring forward. All that energy, balanced on a single breath."];
    if (/feel|close|love|bond|friend/i.test(last.userText)) return [close ? "I can let my guard down with you. That's when I notice the little sounds again." : "I'm still learning your rhythm. I like figuring out when you'll slow down for me."];
    if (/listen|home|explore|path|sounds/i.test(last.creatureText + " " + last.userText)) return [`I keep thinking of ${home}. I want to find out if I can hear ${detail} here too.`];
    return ["Do you mean why I feel that way, or what I want to do next?"];
  }
  if (/\b(?:hello|hi|hey|hiya|good morning|i'm back)\b[.! ]*$/.test(words) || /\b(?:love you|missed you|miss you|hug|cuddle|pet you|best friend|adorable)\b/.test(words)) {
    if (tired) return [`${pause} I'd like your company.`, "Just a gentle hello today. I'm saving my strength."];
    return [pact ? `There's my favorite hello. ${touch}` : `${touch} ${close ? "I like being right here with you." : together}`,
      pact ? `You give me ${beat}. I answer with ${signal}.` : invite, familiar ? "I like the way you make space for me beside you." : `May I answer with ${signal}?`];
  }
  if (/\b(?:explore|race|chase|play|adventure|go next|do next)\b/.test(words)) {
    if (difficult || conditions === "heat" || conditions === "underwater") return [tired ? pause : together, together + " " + touch];
    return [tired ? pause : `${together} I want to find ${detail}.`,
      tired ? "One quiet stop first. Then we can pick a trail." : `I'd start near ${home}. Can you guess what I'd listen for?`, invite];
  }
  if (/\b(?:how are you|how do you feel|are you okay|are you hurt|your health)\b/.test(words)) {
    if (!tired && conditions && conditions !== "dry") {
      const sense = {frost:"A little cold.",heat:"A bit too warm.",snow:"I can feel the flakes landing.",
        snowstorm:"It's hard to see through all that snow.",rain:"I can feel the drops.",storm:"That wind makes me uneasy.",
        shelter:"It's quieter under cover.",underwater:"I can feel the water all around me."};
      return [sense[conditions] + " " + (difficult || conditions === "underwater" || conditions === "heat" || conditions === "frost" ? together : touch)];
    }
    return [tired ? pause : `${lively ? "Full of bounce!" : shy ? "A little watchful." : "Steady."} ${touch}`,
      tired ? "Can we slow down? I could use your company while I rest." : `${close ? "I feel safe enough to get curious." : "I'm getting used to your rhythm."} ${together}`];
  }
  if (/\b(?:thank you|thanks|well done|good job)\b/.test(words)) return [`You noticed! ${touch}`, "I think I grew a little taller hearing that."];
  if (/\b(?:goodnight|good night|bye|see you later)\b/.test(words)) return [`I'll curl up and think about ${home}. Sleep softly.`, `One last hello for the road. Just ${signal}.`];
  if (/\b(?:secret hello|our signal)\b/.test(words)) return [invite];
  return [];
}
