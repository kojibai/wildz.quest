import { ArrowUpRight, Bird, CircleDot, Crosshair, Feather, Footprints, Hexagon, Mountain, Orbit, PawPrint, Shield, Sparkles, Swords, Waves, Wind, Zap } from "lucide-react";
import styles from "./WildsBattle.module.css";

const marks = {
  lunge: ArrowUpRight, dive: Bird, slam: Mountain, sweep: Waves, pounce: PawPrint,
  throw: Orbit, dart: Zap, charge: Wind, coil: Feather, guard: Shield, focus: Crosshair,
  retreat: Footprints, capture: Hexagon, strike: Swords, skill: Sparkles
};

export function BattleGlyph({ move }: { move: keyof typeof marks }) {
  const Mark = marks[move];
  return <i aria-hidden="true" className={styles.glyph} data-move={move}>
    <Mark size={25} strokeWidth={2} />
    {move === "capture" && <CircleDot size={13} />}
  </i>;
}
