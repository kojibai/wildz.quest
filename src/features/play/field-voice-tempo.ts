// Waveform similarity overlap-add. Match adjacent 20 ms windows near the
// requested source time so temperament can change tempo independently of pitch.
export function* tempoWindows(input:Float32Array<ArrayBuffer>, rate:number) {
  const hop = 480;
  if (rate === 1 || input.length < hop * 4) return input;
  const output = new Float32Array(Math.round(input.length / rate));
  output.set(input.subarray(0,2*hop));
  for (let at=hop;at<output.length;at+=hop) {
    const length = Math.min(hop*2,output.length-at);
    const overlap = Math.min(hop,length);
    const target = Math.min(input.length-length,Math.round(at*rate));
    let best = target, score = 0;
    // Coarse correlation followed by a sample-accurate refinement.
    for (const step of [4,1]) {
      const radius = step===4 ? 160 : 3;
      const lo = Math.max(0,best-radius), hi = Math.min(input.length-length,best+radius);
      for(let from=lo;from<=hi;from+=step) {
        let cross=0,energy=1e-9;
        // The same samples, in the same order. Keep the overlapping
        // multiply-adds together without building intermediate windows.
        let j=0;
        for(;j+12<overlap;j+=16) {
          const a=input[from+j]!, b=input[from+j+4]!, c=input[from+j+8]!, d=input[from+j+12]!;
          cross+=output[at+j]!*a;
          cross+=output[at+j+4]!*b;
          cross+=output[at+j+8]!*c;
          cross+=output[at+j+12]!*d;
          energy+=a*a;
          energy+=b*b;
          energy+=c*c;
          energy+=d*d;
        }
        for(;j<overlap;j+=4) {
          const value=input[from+j]!;
          cross+=output[at+j]!*value;
          energy+=value*value;
        }
        if(cross>0 && cross*cross > score*energy) {
          best=from;
          score=cross*cross/energy;
        }
      }
    }
    for(let i=0;i<overlap;i++){
      const mix=i/overlap;
      output[at+i]=output[at+i]!*(1-mix)+input[best+i]!*mix;
    }
    output.set(input.subarray(best+overlap,best+length),at+overlap);
    if (at % (hop * 8) === 0) yield;
  }
  return output;
}

export function fitFieldTempo(input:Float32Array<ArrayBuffer>, rate:number) {
  const windows = tempoWindows(input, rate);
  let step = windows.next();
  while (!step.done) step = windows.next();
  return step.value;
}
