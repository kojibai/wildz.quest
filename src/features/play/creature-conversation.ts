import type { CreatureBrainProjection } from "./creature-consciousness";

// These are ways to express the current moment. No gesture, promise, or
// imagined scene here is an event, an award, or an instruction to the world.
export function creatureConversationChoices(brain: CreatureBrainProjection, message: string): readonly string[] {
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
  const together = shy ? "Could I stay close until I know the sounds here?"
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
  if (yes && last) {
    if (/beside you|sit|quiet|curl up|breath/i.test(last.creatureText)) return ["Right here. I'll settle in beside you and breathe slowly.", "Let's stay like this a little longer."];
    if (/race|next bend/i.test(last.creatureText)) return [tired ? pause : "Ready? You pick the finish. I'll try to give you a head start!", "You go first. I like a chase!"];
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
    return [tired ? pause : `${together} I want to find ${detail}.`,
      tired ? "One quiet stop first. Then we can pick a trail." : `I'd start near ${home}. Can you guess what I'd listen for?`, invite];
  }
  if (/\b(?:how are you|how do you feel|are you okay|are you hurt|your health)\b/.test(words)) {
    return [tired ? pause : `${lively ? "Full of bounce!" : shy ? "A little watchful." : "Steady."} ${touch}`,
      tired ? "Can we slow down? I could use your company while I rest." : `${close ? "I feel safe enough to get curious." : "I'm getting used to your rhythm."} ${together}`];
  }
  if (/\b(?:thank you|thanks|well done|good job)\b/.test(words)) return [`You noticed! ${touch}`, "I think I grew a little taller hearing that."];
  if (/\b(?:goodnight|good night|bye|see you later)\b/.test(words)) return [`I'll curl up and think about ${home}. Sleep softly.`, `One last hello for the road. Just ${signal}.`];
  if (/\b(?:secret hello|our signal)\b/.test(words)) return [invite];
  return [];
}
