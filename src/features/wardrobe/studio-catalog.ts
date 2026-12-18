import { firstPattern, isSignature, patternsPerSource, patternAt, shapeOf, themeOf, themes } from "./atelier";
import { craftsmanship, fromDesignCode, piece, styleSlots, type Category, type Look, type Piece } from "./styles";

export const pageSize = 12;
export type Sort = "featured" | "price" | "rare";

// Interleave cuts and palettes so the first page isn't six recolors in a row.
// Hold only one category, independent of the number of creatures in the vault.
export function browseEditions(origin:string,source:number,slot:Category,classic:readonly Piece[],issued:ReadonlySet<string>,theme:number,page?:number) {
  const choices=theme<0 ? classic.filter(item=>item.category===slot && !issued.has(item.id)) : [];
  const offset=source%6;
  // With no issued pieces the size is known without hashing offscreen
  // editions. Sorting or excluding sold originals needs the complete slot.
  if(page!==undefined && theme<0 && issued.size===0){
    const first=page*pageSize;
    const length=choices.length;
    const result=choices.slice(first,first+pageSize);
    for(let pos=Math.max(0,first-length);pos<Math.min(patternsPerSource,first+pageSize-length);pos++){
      const i=pos%themes.length, row=Math.floor(pos/themes.length);
      result.push(piece(origin,slot,patternAt(source,i,(i+row+offset)%6)));
    }
    return result;
  }
  for(let row=0;row<6;row++){
    for(let i=0;i<themes.length;i++){
      if(theme>=0 && i!==theme)continue;
      const item=piece(origin,slot,patternAt(source,i,(i+row+offset)%6));
      if(!issued.has(item.id))choices.push(item);
    }
  }
  return choices;
}
export function sortEditions(choices:readonly Piece[],sort:Sort) {
  if(sort==="featured")return choices;
  const ranked=choices.map(item=>({item,grade:craftsmanship(item)}));
  return ranked.sort((a,b)=>sort==="rare"? b.grade.multiplier-a.grade.multiplier || b.grade.score-a.grade.score : a.grade.cents-b.grade.cents).map(row=>row.item);
}

// Preview recipes only. Owned pieces always come from the verified closet.
export function previewDesigns(origin:string,codes:readonly string[]|undefined,issued:ReadonlySet<string>) {
  if(!Array.isArray(codes) || codes.length>styleSlots.length)return [];
  return codes.map(fromDesignCode).filter(item=>item.origin===origin && !issued.has(item.id));
}
export function styleSet(origin:string,source:number,look:Look,locked:ReadonlySet<Category>,issued:ReadonlySet<string>,
  theme:number,anchor?:Piece,sample=Math.random) {
  const next={...look};
  if(anchor && anchor.pattern>=firstPattern){
    source=Math.floor((anchor.pattern-firstPattern)/patternsPerSource);
    theme=themeOf(anchor.pattern);
  }
  const palette=theme<0? Math.floor(sample()*16):theme;
  // Try set keeps a signature piece's color lane. Shuffle remains free to
  // mix shapes across the full collection.
  const match=anchor && isSignature(anchor.pattern)?shapeOf(anchor.pattern):undefined;
  for(const [i,slot] of styleSlots.entries()){
    if(locked.has(slot)||slot===anchor?.category)continue;
    const start=match??(anchor?(anchor.pattern+i*5)%6:Math.floor(sample()*6));
    for(let j=0;j<6;j++){
      const item=piece(origin,slot,patternAt(source,palette,(start+j)%6));
      if(!issued.has(item.id) && (anchor || item.id!==look[slot]?.id)){next[slot]=item;break;}
    }
  }
  return next;
}
