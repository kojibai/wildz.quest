// Only public, fixed dialogue from this list may leave the open session.
// Never cache interpolated names, chat, route suggestions or memories.
export const fieldLines = {
  light: ["It’s dark. Want a little light?", "I can light the way. Shall I?"],
  join: ["I'll stay close. Shall we explore?", "I'm ready! You pick the trail."],
  return: ["I'm glad you're back.", "There you are! I missed you."],
  stride: ["Listen. Our steps are in time.", "I know your pace by heart now."],
  curious: ["We've come a long way. What's around the next bend?", "Can I take the lead for a little bit?"],
  rest: ["I'm a little sore. Can we rest?", "My legs feel heavy. Let's take a breath."],
  signal: ["Movement. Can we watch from here this time?", "Something stirred in the water.",
    "Look up. I caught a little movement!", "Shh. Something's moving over there."],
  weather: ["The wind's picking up. Stay close.", "Listen to the rain. All those tiny taps.",
    "Snow! Catch one before it melts.", "Hear the rain on the roof?"],
  shelter: ["Hear that? The thunder sounds smaller in here.", "That rumble… can I walk on your side?",
    "The raindrops are racing. See them?", "Stay near me. I can keep us warm."],
  travel: ["We're up! Look how small everything is.", "Into the water! I'll stay beside you."],
  wildlife: ["Look at those ears. Can the hare hear us?", "A hare! I bet I could hop like that.",
    "Shh. A little bird. Let's stay still.", "That bird spotted us! Should I say hello?",
    "A meadow goat. Let's give it room.", "Oh! A goat. Do you think it likes me?",
    "Easy now. Let's watch without scaring them."]
} as const;
