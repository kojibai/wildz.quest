// Public vocabulary only. A complete trail and the current position never
// leave the device. Use a single bank per delivery so even a cache miss
// cannot disclose which landmark, distance or direction was selected.
export const trailPlaces = [
  "A cave", "A mountain pass", "A hidden valley", "A canyon", "A flooded grotto",
  "A reef", "A deep trench", "Old ruins", "A path in the trees", "A spring", "A cavern", "A floating island"
];
const bearings = ["north","northeast","east","southeast","south","southwest","west","northwest"];
const offers = ["Want to peek?", "Let's explore!"];
export const trailClips = [
  ...trailPlaces, ...Array.from({length:27}, (_,i)=> (i+6)+" meters"),
  ...[...bearings,"right here"].map(word=>word+"."), ...offers
];

export function fieldTrailParts(text:string) {
  const match = /^(A [a-z ]+|Old ruins) (?:([1-9]\d?) m ([a-z]+)|(right here))\. (Want to peek\?|Let's explore!)$/.exec(text);
  if (!match || match[0] !== text || !trailPlaces.includes(match[1]!)) return;
  const [,place,distance,bearing,here,offer] = match;
  if (here) return [place!,here+".",offer!];
  if (!bearings.includes(bearing!) || Number(distance)<6 || Number(distance)>32) return;
  return [place!,distance+" meters",bearing+".",offer!];
}
