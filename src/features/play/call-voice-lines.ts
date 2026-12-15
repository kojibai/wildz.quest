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
