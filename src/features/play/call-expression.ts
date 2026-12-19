// Use the same 256 samples as the speech meter. No FFT, PCM copy, or
// phoneme model. Spectral slope is an articulation cue, not transcription.
export type SpeechFrame = {openness:number; spread:number; emphasis:number; lift:number};

export function readSpeechFrame(out:SpeechFrame, samples:Uint8Array, hz:number,
  gain:number, response:number, remaining:number, ending:number) {
  let energy=0, change=0, previous=samples[0]!-128;
  for (let i=0;i<samples.length;i++) {
    const x=samples[i]!-128;
    energy+=x*x;
    change+=(x-previous)**2;
    previous=x;
  }
  const level=Math.sqrt(energy/samples.length)/Math.max(.12,gain);
  const strength=Math.min(1,Math.max(0,(level-.65)*response/13));
  const brightness=energy ? Math.sqrt(change/energy)*hz/(2*Math.PI) : 0;
  // Round resonant vowels, widen brighter vowels, and narrow the jaw for
  // a hiss. Leave closures and the gaps between scheduled clips silent.
  const bright=Math.min(1,Math.max(0,(brightness-550)/1600));
  out.openness=strength*(1-.65*Math.min(1,Math.max(0,(brightness-1900)/2200)));
  out.spread=(bright*2-1)*strength;
  out.emphasis=strength*strength;
  out.lift=ending*strength*Math.min(1,Math.max(0,(.58-remaining)/.35));
}

export function createCallExpression() {
  return {mouth:0,spread:0,brow:0,accent:0,lift:0};
}
export type CallExpression=ReturnType<typeof createCallExpression>;

// Separate the quick articulation from the slower eyebrow and head gestures.
// Match the same physical response in the 30 Hz mini view and the full call.
export function animateCallExpression(face:CallExpression, frame:SpeechFrame, dt:number) {
  const step=Math.min(.1,dt);
  const fast=1-Math.exp(-36*step), slow=1-Math.exp(-8*step);
  face.mouth+=(frame.openness-face.mouth)*fast;
  face.spread+=(frame.spread-face.spread)*fast;
  face.accent+=(frame.emphasis-face.accent)*slow;
  face.lift+=(frame.lift-face.lift)*slow;
  face.brow+=(Math.min(1,frame.emphasis*.74+Math.abs(frame.lift)*.82)-face.brow)*slow;
}

// Use recognition onset, not microphone volume. A correction to the same
// utterance must not restart the nod. Speech articulation still comes only
// from the output analyser, even when the player is speaking.
export function createListeningPose(seed:number) {
  return {hearing:false, age:0, incline:0, nod:0, brow:0,
    side:seed & 1 ? 1 : -1, duration:.38 + ((seed >>> 1) & 255)/1000,
    depth:.076 + ((seed >>> 17) & 127)/1600,
    curiosity:.23 + ((seed >>> 10) & 127)/400,
    tilt:.07 + ((seed >>> 9) & 255)/3200};
}

export function updateListeningPose(pose:ReturnType<typeof createListeningPose>, hearing:boolean, dt:number) {
  if (hearing && !pose.hearing) pose.age=0;
  pose.hearing=hearing;
  const step=Math.min(.1,Math.max(0,dt));
  pose.age+=step;
  const t=Math.min(1,pose.age/pose.duration);
  const ease=1-Math.exp(-14*step);
  pose.nod+=((hearing ? Math.sin(Math.PI*t)**2*pose.depth : 0)-pose.nod)*ease;
  pose.incline+=((hearing ? pose.side*pose.tilt : 0)-pose.incline)*ease;
  pose.brow+=((hearing ? .19+pose.curiosity*(1-t) : 0)-pose.brow)*ease;
}
