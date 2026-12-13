import type { PortableCardAsset } from "./portable-card";
import { companionQuery, companionSearch, hasCrewExperience, type HeldConditions } from "./companion-collection";

export { trailCard } from "./trail-card-index";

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
