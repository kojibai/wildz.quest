import type { RenderedVoice } from "./local-neural-voice";

export function trimNeuralPadding(samples: Float32Array<ArrayBuffer>, hz: number, phrase?: string, paddingScale = 1) {
  let start = 0, end = samples.length;
  while (start < end && Math.abs(samples[start]!) < .001) start++;
  if (start === end) throw new Error("wildz_silent_voice_phrase");
  while (end > start && Math.abs(samples[end - 1]!) < .001) end--;
  // Leave attack and breath tails intact, including soft consonants.
  // At a join both buffers contribute padding. Retain a little more
  // space after a sentence than between clauses, without retiming speech.
  const attack = phrase === undefined ? .045 : .025;
  const release = phrase === undefined ? .105 : /[.!?…]["’”)]*$/.test(phrase) ? .065 : .035;
  return samples.subarray(Math.max(0, start - Math.round(hz * attack * paddingScale)), end + Math.round(hz * release * paddingScale));
}
// Cut only the middle of sustained quiet. Keep the sound on both sides,
// including unvoiced consonants and short closures inside words. Never
// retime or write into a cached waveform. Only count internal punctuation.
export function shortenSpeechPauses(input:Float32Array<ArrayBuffer>, hz:number, text:string) {
  const marks = text.match(/[,;:.!?…]+["’”)]*\s+(?=\S)/g);
  if (!marks) return input;
  const minimum = Math.ceil(hz * .1);
  const gaps: {start:number; quiet:number}[] = [];
  let quiet = 0;
  for (let i=0; i<input.length; i++) {
    if (Math.abs(input[i]!) < .003) { quiet++; continue; }
    if (quiet >= minimum && i > quiet) {
      gaps.push({start:i-quiet,quiet});
    }
    quiet = 0;
  }
  if (!gaps.length) return input;
  if (gaps.length > marks.length) {
    gaps.sort((a,b)=>b.quiet-a.quiet);
    gaps.length=marks.length;
    gaps.sort((a,b)=>a.start-b.start);
  }
  // When a punctuation mark didn't produce silence, use the gentler
  // sentence cap rather than guessing which gap belongs to a comma.
  const edits=gaps.map(({start,quiet},i)=>{
    const sentence=gaps.length!==marks.length || /[.!?…]/.test(marks[i]!);
    const keep=Math.min(Math.ceil(quiet/2),Math.round(hz*(sentence ? .075 : .045)));
    return {at:start+Math.floor(keep/2),cut:quiet-keep};
  });
  const output = new Float32Array(input.length-edits.reduce((n,g)=>n+g.cut,0));
  let from=0, to=0;
  const fade=Math.round(hz*.003);
  for (const {at,cut} of edits) {
    output.set(input.subarray(from,at),to);
    to+=at-from;
    from=at+cut;
    for (let j=0;j<fade;j++) {
      const mix=j/fade;
      output[to++]=input[at+j]!*(1-mix)+input[from++]!*mix;
    }
  }
  output.set(input.subarray(from),to);
  return output;
}

// Joining is private and all-or-nothing. Remove encoder padding before
// adding a single breath at the boundary between complete word groups.
export function joinSpeech(parts: readonly RenderedVoice[], gapsMs:readonly number[]): RenderedVoice | undefined {
  if (!parts.length || gapsMs.length!==parts.length-1) return;
  const clips: Float32Array[]=[];
  let length=0;
  for (const {samples,sampleRate} of parts) {
    if (sampleRate!==24000) return;
    let a=0,b=samples.length;
    while (a<b && Math.abs(samples[a]!)<.001) a++;
    while (b>a && Math.abs(samples[b-1]!)<.001) b--;
    if (a===b) return;
    const clip=samples.subarray(Math.max(0,a-144),b+192);
    clips.push(clip);
    length+=clip.length;
  }
  const samples=new Float32Array(length+gapsMs.reduce((n,ms)=>n+ms*24,0));
  let offset=0;
  for (const [i,clip] of clips.entries()) {
    samples.set(clip,offset);
    offset+=clip.length+24*(gapsMs[i]??0);
  }
  return {samples,sampleRate:24000};
}
