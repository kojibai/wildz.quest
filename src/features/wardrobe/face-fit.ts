// Retain only bounded cosmetic proportions. A fit cannot change a character,
// their equipment, their reach or the identity attached to the save.
const limits = {
  jaw:[.76,.98], cheek:[.91,1.06], faceHeight:[.96,1.04], temple:[.88,1.05],
  eyeSpacing:[.071,.09], eyeSize:[.027,.036], eyeHeight:[.45,.63], eyeTilt:[-.10,.10],
  noseWidth:[.023,.037], noseLength:[.035,.06], mouthWidth:[.042,.057], lipFullness:[.007,.013],
  chin:[.009,.025], browTilt:[-.12,.12]
} as const;
export type FaceFit = Readonly<Record<keyof typeof limits,number> & {skin:string; version:'wildz.face-fit.v1'}>;
type Point = {x:number;y:number;z:number};
export function isFaceFit(value:unknown):value is FaceFit {
  if (!value || typeof value!=='object') return false;
  const fit=value as FaceFit;
  return fit.version==='wildz.face-fit.v1' && /^#[a-f0-9]{6}$/i.test(fit.skin)
    && Object.keys(fit).length===Object.keys(limits).length+2
    && Object.entries(limits).every(([key,[lo,hi]])=>{
      const n=fit[key as keyof typeof limits];
      return Number.isFinite(n) && n>=lo && n<=hi;
    });
}

export function measureFace(points:readonly Point[],aspect:number,skin:string):FaceFit|null {
  if (points.length<468 || !Number.isFinite(aspect) || aspect<=0) return null;
  const span=(a:number,b:number)=>Math.hypot(points[a]!.x-points[b]!.x,aspect*(points[a]!.y-points[b]!.y));
  const width=span(234,454), height=span(10,152);
  const turn=span(1,234)/span(1,454);
  if (width<.12 || height/width<.85 || height/width>1.95 || turn<.58 || turn>1.72) return null;
  const eyeSpan=(span(33,133)+span(362,263))*.5;
  const values={
    jaw:span(172,397)/width*1.12, cheek:1.0+(.775-width/height)*.6,
    faceHeight:1+(height/width-1.27)*.28, temple:span(127,356)/width,
    eyeSpacing:(span(33,263)+span(133,362))/width*.093,
    eyeSize:eyeSpan/width*.15, eyeHeight:(span(159,145)+span(386,374))/eyeSpan*.78,
    eyeTilt:((points[133]!.y-points[33]!.y)+(points[362]!.y-points[263]!.y))*aspect/(2*eyeSpan),
    noseWidth:span(98,327)/width*.125, noseLength:span(168,2)/height*.17,
    mouthWidth:span(61,291)/width*.137, lipFullness:(span(0,13)+span(14,17))/height*.12,
    chin:span(17,152)/height*.11, browTilt:((span(105,159)+span(334,386))/width-.21)*1.4
  };
  for(const key of Object.keys(limits) as (keyof typeof limits)[]){
    const [lo,hi]=limits[key];
    values[key]=Math.max(lo,Math.min(hi,values[key]));
  }
  const result={version:'wildz.face-fit.v1',skin,...values} as const;
  return isFaceFit(result)?result:null;
}
