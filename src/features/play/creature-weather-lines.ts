// A request expresses a desire. The answer explains that desire without
// claiming that we found shelter, went somewhere or earned anything.
export const weatherLines = {
  heat:{
    offers:["Can we follow the shadows?", "Let's look for a cool breeze.", "How about a shady little detour?",
      "I'd pick a quiet spot out of the sun.", "Can we rest in the shade?", "Let's find somewhere cool."],
    reasons:["I want to feel the air cool down.", "The heat makes me want to slow down.", "I like the cool edges of a shadow.",
      "I'm getting a little too warm.", "I feel sleepy in this heat.", "It's easier to think when I'm cool."]
  },
  frost:{
    offers:["Could we walk a little closer?", "Let's find a warm patch.", "Can we keep each other warm?",
      "How about a brisk little walk?", "I'd like to stay close until I warm up.", "Let's look for a bit of sunshine."],
    reasons:["I can feel the chill all over.", "I warm up faster with company.", "The cold makes me want to curl up.",
      "I'm trying to shake off a shiver.", "A little warmth would feel good.", "I get quiet when I'm cold."]
  },
  underwater:{
    offers:["Can we float side by side?", "Let's see where the bubbles go.", "Could we swim a little slower?",
      "I'd like to listen to the water.", "Shall we follow a bubble?", "Let's glide for a while."],
    reasons:["I like the way everything sounds softer.", "I want to hear the little sounds down here.",
      "I like feeling the water move around me.", "It's so easy to drift apart down here.",
      "I want to see what floats past.", "I'm curious about the way bubbles move."]
  }
} as const;

// Separate requests and reasons so a single cold opening stays small.
export const weatherPhrases=Array.from({length:6},(_,i)=>Object.values(weatherLines)
  .flatMap(group=>[group.offers[i]!,group.reasons[i]!])).flat();
