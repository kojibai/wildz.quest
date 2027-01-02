import { WildzTrailer } from "../guide/WildzTrailer";
import Link from "next/link";
import { WildzHomeLink } from "../guide/WildzHomeLink";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import styles from "../guide/reader.module.css";
export const metadata = publicPageMetadata("About Wildz — Free Browser Creature Adventure", "Discover Wildz, an open-source browser game about living creature companions, exploration, and building. Official game information and source code.", "/about");
export default function AboutPage() {
  return <main className={styles.page}>
    <nav aria-label="Site navigation"><WildzHomeLink /><Link prefetch={false} href="/guide">How to play</Link><Link prefetch={false} href="/laws">World law</Link></nav>
    <header><p className={styles.eyebrow}>THE OFFICIAL WILDZ GAME</p><h1>Companions.<br />Discovery. A place to belong.</h1><p>Wildz is a free browser adventure built around living creature companions. Gather resources, build in the world, and carry your creatures’ cards and your adventure history with you.</p><Link prefetch={false} className={styles.play} href="/">Play at wildz.quest →</Link></header>
    <WildzTrailer film="the-promise" />
    <section><h2>Wildz 15 · In Motion</h2><p>Ease into a walk, sprint through a cave mouth and let your last move shape the next dream. <Link prefetch={false} href="/guide/wildz-15">See what changed in Wildz 15 →</Link></p></section>
    <section><h2>Wildz 14 · Worldmakers</h2><p>One unbounded world in a browser. Dive with a companion, duel on the trail, keep a field journal and describe the home you want to build. <Link prefetch={false} href="/guide/wildz-14">Open Worldmakers and try the local design lab →</Link></p></section>
    <section><h2>Wildz 13 · Unbounded</h2><p>Explore a world with no last region, chat with your creature offline and fly together in your dreams. <Link prefetch={false} href="/guide/wildz-13">Explore the update</Link></p></section>
    <section><h2>Wildz 12 · A World That Remembers</h2><p>Call your companion from the trail, build a shelter together and carry your shared history to another device. <Link prefetch={false} href="/guide/wildz-12">See what’s new in Wildz 12 →</Link></p></section>
    <section><h2>What makes the world yours</h2><p>Creature collecting is the beginning. Learn your companions’ abilities, spend time exploring with them, and create a home that reflects how you like to play. Public profiles and shareable creature cards give your discoveries a place outside the game.</p><p>Wildz runs in a modern web browser with JavaScript and WebGL. Mobile touch controls and desktop controls make the same world accessible on different devices.</p></section>
    <section><h2>An open-source world</h2><p>The Wildz project is open source under the MIT license. Its code includes the game and its Receiz integration for identity, portable cards, and verified history.</p><p><a href="https://github.com/kojibai/wildz.quest">View the official source code on GitHub</a> or <a href="https://github.com/kojibai/wildz.quest/issues">report a game issue</a>.</p></section>
    <section><h2>World materials</h2><p>Powered by <a href="https://polyhaven.com">Poly Haven</a>. Creation surfaces include free CC0 wood and stone textures. <a href="/materials/creation/CREDITS.md">Material sources and credits</a>.</p></section>
    <section><h2>Start with one discovery</h2><p>You do not need to understand every system to begin. Explore, follow a companion signal, and find a reason to return. Our <Link prefetch={false} href="/guide">beginner’s guide</Link> explains movement, gathering, building, companions, and saving your account.</p></section>
    <footer><Link prefetch={false} href="/">Play Wildz</Link><Link prefetch={false} href="/guide">Explorer’s guide</Link><Link prefetch={false} href="/laws">World law</Link></footer>
  </main>;
}
