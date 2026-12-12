// A spelling heuristic for the game's generated names, independent of device
// locale and speech services. The exported policy travels with the value replay.
export const namePolicy = Object.freeze({
  source: "manifest.variant.traits.identity.name.display",
  rule: "Single generated v3 name. Add length and spelling bonuses once. Split into alternating vowel and consonant runs. Match every run to the spelling rules.",
  lengthBps: Object.freeze({ 3: "10000", 4: "5000", 5: "2500" }),
  vowelRunsBps: Object.freeze({ 1: "1000", 2: "1000", 3: "500" }),
  vowels: "^[aeiouy]$|^(ai|au|ay|ea|ee|ei|ey|ie|oa|oe|oi|oo|ou|ue|ui)$",
  consonants: "^[bcdfghjklmnprstvwxyz]$|^(bl|br|ch|cl|cr|dr|fl|fr|gl|gr|kn|pl|pr|sh|sk|sl|sm|sn|sp|st|sw|th|tr|tw|wh|wr|ng|nk|rd|rn|rt|nt|nd|ll|ss)$"
});

const vowels = new RegExp(namePolicy.vowels);
const consonants = new RegExp(namePolicy.consonants);

export function sealedNameBonus(original: string) {
  const length = original.length;
  const lengthBps = length === 3 || length === 4 || length === 5 ? namePolicy.lengthBps[length] : "0";
  let groups = 0;
  for (const run of original.toLowerCase().match(/[aeiouy]+|[^aeiouy]+/g) ?? []) {
    if (vowels.test(run)) groups++;
    else if (!consonants.test(run)) { groups = 0; break; }
  }
  const spellingBps = groups === 1 || groups === 2 || groups === 3 ? namePolicy.vowelRunsBps[groups] : "0";
  const nameMultiplierBps = String(10000 + Number(lengthBps) + Number(spellingBps));
  return { original, lengthBps, spellingBps, nameMultiplierBps };
}
