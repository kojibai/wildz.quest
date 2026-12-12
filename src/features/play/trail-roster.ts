import type { PortableCardAsset } from "./portable-card";
import { companionQuery, companionSearch, hasCrewExperience, type HeldConditions } from "./companion-collection";

// The inventory remains the source. Store offsets only, never copies or admission
// results. The first occurrence wins just as it does in selectedAsset().
const offsets = new WeakMap<readonly PortableCardAsset[], Map<string,number>>();
export function trailCard(cards:readonly PortableCardAsset[], id:string) {
  if (!id || !cards.length) return undefined;
  if (cards[0]?.id===id) return cards[0];
  if (cards.length < 128) return cards.find(card=>card.id===id);
  let table=offsets.get(cards);
  if (!table) {
    table=new Map();
    for(let i=0;i<cards.length;i++) {
      const key=cards[i]!.id;
      if(!table.has(key)) table.set(key,i);
    }
    offsets.set(cards,table);
  }
  const index=table.get(id);
  if(index!==undefined && cards[index]?.id===id) return cards[index];
  if(index!==undefined) offsets.delete(cards);
  return cards.find(card=>card.id===id);
}

export type TrailFilter="All"|"Favorites"|"Family"|"Care"|"Victory"|"Healed";
export function trailRoster(cards:readonly PortableCardAsset[], conditions:HeldConditions) {
  const search=companionSearch(cards,conditions);
  return (query:string, filter:TrailFilter, favorites:ReadonlySet<string>, exclude?:string)=>{
    const tokens=companionQuery(query);
    if(!exclude && !tokens.length && filter==="All") return cards;
    return cards.filter((card,i)=>{
      if(card.id===exclude) return false;
      if(filter==="Favorites" && !favorites.has(card.id)) return false;
      if(tokens.length && !search.matches(i,tokens)) return false;
      return filter==="All" || filter==="Favorites" || hasCrewExperience(card,filter,conditions[card.id]);
    });
  };
}
