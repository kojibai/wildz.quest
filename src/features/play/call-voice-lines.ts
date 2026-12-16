// Exact public sentences already used in creature-conversation. Only the
// acoustic renderer reads this index. It never chooses a creature's words.
export const callVoiceLines = [
  "I can hear you just fine.", "Your voice comes through the storm.", "Even through the water, I can hear you.", "Right here.",
  "How do I sound to you?", "I'm listening.", "Every word.", "Yes!",
  "My ears perk up when you say that.", "I'd put my paw right against your hand.", "My tail wants to curl into a heart.", "I'd dip one wing just for you.",
  "I can feel a tiny hop coming on.", "I lift my chin a little higher around you.", "I like being right here with you.", "There's my favorite hello.",
  "Full of bounce!", "Steady.", "A little watchful.", "I feel safe enough to get curious.",
  "I'm getting used to your rhythm.", "Can we find cover together?", "Let's take the shady way.", "Shall we drift together?",
  "Can we walk close for warmth?", "Could I stay close until I know the sounds here?", "Race you to the next bend?", "Shall we listen for a moment?",
  "A little cold.", "A bit too warm.", "I can feel the flakes landing.", "It's hard to see through all that snow.",
  "I can feel the drops.", "That wind makes me uneasy.", "It's quieter under cover.", "I can feel the water all around me.",
  "I'm still sore.", "A short rest beside you would help.", "I'm sleepy.", "Can we curl up somewhere quiet?",
  "I'd like your company.", "You noticed!", "Can we slow down?", "I could use your company while I rest.",
  "Try two quick taps next.", "Try one slow tap next.", "Try a little whistle next.", "Try a soft hum next.",
  "Want to make up a call of our own?", "Loud and clear.", "Can you hear me too?", "I like the way you make space for me beside you."
];

// Kept separate so installed call audio remains reusable after an update.
// Interleaved by pack so paired sentences use a single file.
export const callReplyLines = [
  "You've got me curious.",
  "What part should we figure out together first?",
  "Tell me the next bit?",
  "I might be missing something.",
  "Everything sounds different under the water.",
  "Can you put it another way?",
  "Do you feel it too?",
  "I feel steady.",
  "Let's drift for a moment.",
  "Our bond feels deep and sure.",
  "What do you see down here?",
  "I feel bright with strength.",
  "Give me a moment to take that in.",
  "Our bond feels warm and trusting.",
  "What matters most to you?"
];

// The renderer interleaves groups by column. Column zero preserves the
// original five clips byte for byte. Only an exact public line gets a hit.
export const walkingReplyGroups = 5;
export const walkingReplyLines = [
  ["Which way did we come from?", "I'm listening to the rhythm of the rain.",
    "I could use a patch of shade.", "I was wondering about your answer too. What do you think?",
    "I can hear you over the rain. Go on."],
  ["I want to remember the route with you.", "I'm waiting for the wind to ease.",
    "I feel the chill every time I breathe.", "Once we find enough timber, could we choose a spot together?",
    "Stay close. Can we talk under cover?"],
  ["I'd start on shore, above the waterline.", "The snow makes everything sound softer.",
    "I can relax a little under cover.", "Once we find enough stone, could we choose a spot together?",
    "I like listening to you in the snow. Tell me a little more."],
  ["I'm curious.", "I can barely see past the swirling snow.", "Could we take a breather?",
    "It's easier to pick out one sound if we both hold still.",
    "I'd like to rest a little. Will you stay close?"],
  ["What caught your eye out here?", "I want to know which of us can hear the faintest sound.",
    "I'm feeling good enough to keep going. How about you?", "I've got energy to spare. Want to see how fast I can go?",
    "Yes, I hear you. I'm right here."]
].flat();

// Public, exact sentences only. The live trail decides the advice before
// playback. Never put names, journal entries or generated dialogue here.
export const trailAdviceLines = [
  "I'd put shelter first.",
  "There's a build close by.",
  "I'd like a quiet trail shelter.",
  "Shall we finish that one together first?",
  "How about a trail shelter?",
  "Let's find dry ground for a shelter.",
  "We need more timber, and I spotted some nearby.",
  "A bridge needs two level banks.",
  "We need more stone, and I spotted some nearby.",
  "I'd look for a level ledge before we build.",
  "Let's gather more timber first.",
  "A little shelter away from the edge, maybe?",
  "Let's gather more stone first.",
  "I'm not sure we've been here together.",
  "We have the materials.",
  "What looks familiar to you?",
  "Let's find a clear spot.",
  "Let's land first.",
  "Let's look for dry ground and gather timber and stone.",
  "I'd like to find a level spot for a shelter."
];

// Complete phrases for field observations. Journal details stay live.
export const trailViewLines = [
  "There's a stretch of rock here.",
  "I see grass along this stretch.",
  "There's a trail right here.",
  "There's sand here.",
  "I can see bare earth.",
  "I can see the shallows.",
  "There's deep water here.",
  "We're up on a mountain peak.",
  "We're in the air.",
  "I can't place our last stop.",
  "What do you remember about it?",
  "What catches your eye?"
];

// The journal selects a public activity only. No recorded labels, places,
// names or other personal details can enter this audio bank.
export const trailMemoryLines = [
  "Your journal marks our first meeting place.",
  "Your notes mark a gathering spot.",
  "Your journal marks our building site.",
  "Your journal marks a discovery along the way.",
  "Your notes point to a rest at home.",
  "Your journal marks our campfire.",
  "Your notes point to a mountain summit.",
  "Your notes mention a rest on the peak."
];

// Exact follow-ups from proofGroundedCreatureReplyText and trail advice.
// Only public catalog habitats are eligible. Personal places stay live.
export const callFollowUpLines = [
  "You've got my attention.",
  "Can we slow down while we talk?",
  "Let me stay beside you while I listen.",
  "I'd love a place to rest with you.",
  ...[
    "Mint Grove", "Spark Den", "Trade Crossing", "Titan Gate",
    "Beryl Marsh", "Cloudstep Ridge", "Copper Hollow", "Dawn Orchard", "Ember Basin",
    "Glasswater Coast", "Moonroot Vale", "Prism Prairie", "Rune Caves", "Sunveil Mesa"
  ].map(home=>"Do you mean here with you, or back in "+home+"?")
];

// Only public sentence audio. The actual month, weather and remembered
// gesture are chosen by the existing conversation, never by this list.
export const callContextLines = [
  ...["Aethon","Virelai","Solari","Amarin","Kaelus","Umbriel","Noktura","Liora"].flatMap((month,i)=>{
    const season=["spring","summer","autumn","winter"][Math.floor(i/2)];
    return ["It's "+month+", "+season+" in the Wildz.",month+" is part of "+season+"."];
  }),
  ...["spring","summer","autumn","winter"].map(season=>"What's your favorite part of "+season+"?"),
  "Can we catch a flake?", "I like how quiet the snow feels.", "Listen to the drops with me.",
  "Can we stay under cover a little longer?",
  "That's ours!", "I know that one.", "Our very own hello.",
  ...["a flick of one ear","a little paw wave","a heart made with my tail","a little bow of my wings",
    "one tiny hop","a proud little nod"].flatMap(signal=>["Here's "+signal+" in return.","Here's "+signal+".","I do "+signal+"."]),
  ...["two quick taps","one slow tap","a little whistle","a soft hum"].map(beat=>"You do "+beat+".")
];

// First introductions for the four flagship families. Only these public
// names are bundled. Personal names stay on the player's device.
export const callIntroductionLines = [
  "What do you like to be called?", "I like the way it sounds when you say it softly.",
  ...["SealCub","Voltray","Ledgerfox","Titanseal"].flatMap(name=>[
    "My name is "+name+".","You can call me "+name+".","It's "+name+"."
  ]),
  ...["Mint Grove","Spark Den","Trade Crossing","Titan Gate"].map(home=>"My first home is "+home+".")
];

// Public words around a private name. Never include the name in a pack.
export const callAddressParts = ["I'll call you", "You're", "I know that one!"];
// Only the public words surrounding a recollection. Never store the quote.
export const callRecallParts = [
  "I remember our last talk. You said",
  "and I have been turning it over in my thoughts.",
  "You said,"
];

// Only public words already spoken in creature-conversation. These are
// acoustic possibilities, never evidence that two companions made a pact.
export const callBondLines = [
  "How about a secret hello?",
  "I know how to be small and quiet. Would you like me beside you?",
  "I'll come closer. Want to tell me, or should we just sit a while?",
  "I'll stay. We can listen to each other breathe for a bit.",
  "I got the wrong end of that. Which part did I miss?",
  "Let me listen again. What should I have heard?",
  "That's okay. I'll give you a little room.",
  "Okay. I'll follow your lead.",
  "Another time, then. I'll be quiet.",
  ...["two quick taps","one slow tap","a little whistle","a soft hum"].flatMap(beat=>[
    "If words are hard, just give me "+beat+". I'll listen.",
    "You give me "+beat+","
  ]),
  ...["a flick of one ear","a little paw wave","a heart made with my tail","a little bow of my wings",
    "one tiny hop","a proud little nod"].map(signal=>"and I'll answer with "+signal+".")
];

// Exact, public speech fragments only. The companion chooses the answer
// independently and the existing voice performs it at the creature's pace.
export const trailLessonLines = [
  "Open the Foraging Satchel.",
  "Let's find a friend!",
  "Tap the terrain to scan.",
  "Choose Gather kindling, then Build bonfire on dry ground.",
  "Tap the ground to scan for a wild creature.",
  "When a signal appears, check the hiding spot.",
  "We've got kindling!",
  "Let's take a few steps together.",
  "Something's hiding there! Tap the cover by the signal.",
  "Choose Build bonfire in the Foraging Satchel.",
  "Tap the ground to scan for company.",
  "Try tapping a different patch of ground.",
  "Look up! Tap the signal in the air.",
  "There's a signal in the water. Tap the cover there.",
  "Watch for a warmer signal."
] as const;
