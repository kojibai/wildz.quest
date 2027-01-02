import Link from "next/link";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { WildzHomeLink } from "../WildzHomeLink";
import styles from "../reader.module.css";
import motion from "./motion.module.css";

const path = "/guide/wildz-15";
const title = "Wildz 15 — In Motion";
const description = "Learn how to set your pace, link gestures, cross caves with a companion and carry a rune from one dream to the next in Wildz 15.";
export const metadata = publicPageMetadata(title, description, path);
const article = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: title,
  description,
  url: WILDZ_PRODUCT.origin + path,
  image: WILDZ_PRODUCT.origin + WILDZ_PRODUCT.discoveryImage,
  author: { "@type": "Organization", name: "Wildz", url: WILDZ_PRODUCT.origin }
};
const docs = "https://github.com/kojibai/wildz.quest/blob/main/docs/release/v15.0.0";

export default function InMotion() {
  return <main className={styles.page}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(article) }} />
    <nav aria-label="Site navigation"><WildzHomeLink /><Link prefetch={false} href="/guide">Field guide</Link><Link prefetch={false} href="/about">About</Link></nav>
    <header className={motion.cover}>
      <span className={styles.eyebrow}>WILDZ　/　Version 15.0.0</span>
      <h1>In Motion</h1>
      <p>One thumb sets your pace.<br />The other shapes your next move.</p>
      <Link prefetch={false} className={styles.play} href="/">Play Wildz →</Link>
    </header>
    <section>
      <span className={styles.eyebrow}>01　/　ON THE TRAIL</span>
      <h2>Find your stride.</h2>
      <p>Ease the left stick forward to walk. Push farther to jog, then run. At the edge, you can sprint at 18 mph. Keep steering and sweep the right stick into your next gesture without lifting your thumb.</p>
      <p>Watch your explorer’s feet on uneven ground. At a tree, tap an apple to pick it or aim lower at the trunk for timber.</p>
    </section>
    <section>
      <span className={styles.eyebrow}>02　/　UNDER THE KAI SKY</span>
      <h2>Follow the light back out.</h2>
      <p>Walk straight into a cave with your companion. Turn around and look for daylight at the entrance. You can walk back through it, too. Outside, the same sun that crosses the sky sets the direction of your shadows. Watch the stars turn as Kai Luna changes phase.</p>
    </section>
    <section>
      <span className={styles.eyebrow}>03　/　AT THE TABLE</span>
      <h2>Call the next card.</h2>
      <p>Find a dealer and try Higher or Lower. In blackjack, watch your explorer signal a hit or stand. Before heading back out, visit a shopkeeper and see which tools you can make with the materials in your pack.</p>
    </section>
    <section>
      <span className={styles.eyebrow}>04　/　DREAM LAND</span>
      <h2>Remember the last rune.</h2>
      <p>Fall asleep with a companion. Fly through gates, recall a pattern in the orchard and time your touch with the tide. Your last sequence travels with you as those three challenges return with a twist.</p>
    </section>
    <section>
      <h2>Bring your world with you.</h2>
      <p>Keep your existing installation. When <strong>Update</strong> appears, choose a good moment to apply it. To move devices, <Link prefetch={false} href="/guide#save-and-restore">save your game and restore the original Identity Record</Link>. Keep that file private.</p>
      <details><summary>How Wildz handles a long history</summary>
        <p>Travel saves reuse earlier entries. Opening a large history now avoids feeding the same text to the browser over and over. Large imports can still use substantial memory.</p>
        <a href={docs + "-qualification.md"}>Read the measurements and limitations →</a>
      </details>
    </section>
    <footer><a href={docs + ".md"}>All changes</a><a href={docs + "-ledger.md"}>73 commits</a><Link href="/guide/wildz-14" prefetch={false}>Wildz 14 · Worldmakers</Link></footer>
  </main>;
}
