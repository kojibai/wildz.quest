import { Crown, ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import type { Piece } from "./styles";
import css from "./welcome.module.css";

// Only the verified and equipped delivery reaches this component.
export function EditionWelcome({pieces}:{pieces:readonly Piece[]}) {
  const first=pieces[0];
  return <span role="status" className={css.welcome} style={{"--ink":first.color} as CSSProperties}>
    <span className={css.seal}><Crown aria-hidden size={18}/></span>
    <span><strong>{first.name}{pieces.length>1?" +"+(pieces.length-1):""}</strong>
      <small>{pieces.length>1?"New editions equipped":"1 of 1 · Now yours"} · #{first.id.slice(0,8).toUpperCase()}</small>
    </span>
    <ChevronRight aria-hidden size={17}/>
  </span>;
}
