// Public performances keyed to the things a creature naturally notices.
// Keep each set together so an invitation and its reason share one pack.
export const callDetails = [
  {
    place:"cave", hear:"I hear you. Even the soft bits.", greeting:"I was hoping for a familiar sound.",
    storm:"The wind keeps swallowing the little sounds.", why:"I want to hear your voice between the gusts.",
    cover:"Can we talk somewhere the wind can't reach?", wait:"Let's count the gaps between the rumbles."
  },
  {
    place:"mountain-pass", hear:"I can hear you clear across a valley!", greeting:"Your hello makes me want to climb something.",
    storm:"I'd leave the high ground for later.", why:"I'd rather see the sky clear from somewhere dry.",
    cover:"Let's find cover and watch the sky.", wait:"Tell me when you see a gap in the clouds."
  },
  {
    place:"spring", hear:"I hear you, clear as water.", greeting:"Oh, that made me feel all warm.",
    storm:"I like a little weather. This is a lot.", why:"I like listening to a storm from the dry side.",
    cover:"Can we find a dry spot together?", wait:"I wonder where all this water goes."
  },
  {
    place:"ruin", hear:"I hear you. Every little change.", greeting:"I like the way you say hello.",
    storm:"I'm trying to find a rhythm in the storm.", why:"It's easier to pick out a pattern when I'm still.",
    cover:"Let's get under cover for a bit.", wait:"Try tapping along with me."
  },
  {
    place:"canopy-route", hear:"I hear you! Do that again.", greeting:"That puts a spring in my step!",
    storm:"Even I don't want to race this wind.", why:"I like a breeze that lets me keep my balance.",
    cover:"Help me find a place out of the wind?", wait:"I want to see which way the wind turns."
  },
  {
    place:"hidden-valley", hear:"I can hear you. I'm close.", greeting:"Come a little closer if you like.",
    storm:"Where do the little ones hide in this weather?", why:"I'd feel better if we were tucked away together.",
    cover:"Can we take shelter side by side?", wait:"Let's keep an eye out for tiny footprints."
  }
] as const;

export const callDetailLines = (["hear","greeting","storm","why","cover","wait"] as const)
  .flatMap(part=>callDetails.map(detail=>detail[part]));
