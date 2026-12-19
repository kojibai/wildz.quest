// A second way to express each interest. The question and the reason
// belong to that interest, even when several companions share it.
export const reflections = [
  {place:"cave", wonder:"Would a whisper come back even smaller?", reason:"It's like getting an answer from the dark."},
  {place:"mountain-pass", wonder:"What would we see from the very top?", reason:"I want to see where our trail disappears."},
  {place:"spring", wonder:"Can you see two ripples pass through each other?", reason:"I like watching one tiny splash travel so far."},
  {place:"ruin", wonder:"What if we found two that almost match?", reason:"I keep finding little differences when I look twice."},
  {place:"canopy-route", wonder:"Can you tell which leaf will move first?", reason:"I want to catch the wind changing its mind."},
  {place:"hidden-valley", wonder:"How far could we follow a trail of tiny prints?", reason:"Footprints tell a story without a sound."}
] as const;

export const invitations = [
  "I have a little challenge for you.", "I know a game we could try.", "Let me pick this time.",
  "I have a quiet idea.", "Let's take turns.", "There's something I want to try with you."
] as const;

export const welcomes = [
  "Oh, hi!", "Hello there.", "Hey, come sit with me.", "I like hearing you say that.",
  "Hi! You have my attention.", "Well, hello!"
] as const;

export const feelings = [
  "I feel light as a feather.", "A little restless.", "I feel like taking my time.",
  "I'm in a playful mood.", "A bit quiet today.", "I'm ready to wander."
] as const;

export const questions = [
  "What would you stop for?", "Do you notice things like that too?", "What's your favorite little thing?",
  "Is there something you could watch for hours?", "What do you like best?", "What makes you curious?"
] as const;

// Grouped by use, so a different delivery of the same intent can reuse the
// same small download. Only public sentences enter the recording script.
export const phrasingLines = Array.from({length:6},(_,i)=>[
  reflections[i]!.wonder,reflections[i]!.reason,invitations[i]!,welcomes[i]!,feelings[i]!,questions[i]!
]).flat();
