import Link from "next/link";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import styles from "./release.module.css";

const title = "Wildz 12 — A World That Remembers";
const description = "Call your AI companion, build a home and take your creature’s history with you. Explore Wildz 12, a free open-world creature collecting game for mobile and desktop browsers.";
const path = "/guide/wildz-12";
export const metadata = publicPageMetadata(title, description, path);
const story = {
  "@context": "https://schema.org", "@type": "Article",
  headline: title, description, inLanguage: "en-US",
  url: WILDZ_PRODUCT.origin + path,
  about: { "@id": WILDZ_PRODUCT.origin + "/#game" },
  author: { "@type": "Organization", name: "Wildz", url: WILDZ_PRODUCT.origin },
  image: WILDZ_PRODUCT.origin + WILDZ_PRODUCT.discoveryImage
};

export default function ReleasePage() {
  return <main className={styles.page}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(story) }} />
    <nav aria-label="Wildz">
      <Link href="/" prefetch={false}>Wildz</Link>
      <Link href="/guide" prefetch={false}>Field guide</Link>
      <a href="#changes">Patch notes ↓</a>
    </nav>
    <article>
      <header>
        <div>
          <p className={styles.label}>Wildz &nbsp; / &nbsp; Version 12.0.0</p>
          <h1>A World That<br /><em>Remembers</em></h1>
          <p>Meet a creature. Take it somewhere neither of you has been. Ask what it remembers.</p>
          <Link className={styles.play} href="/" prefetch={false}>Play Wildz free <span aria-hidden>→</span></Link>
        </div>
      </header>
      <section className={styles.intro}>
        <p className={styles.label}>From a dive with Ledgerfox</p>
        <blockquote>“Everything sounds different under the water. Do you feel it too?”</blockquote>
        <p>That was our companion’s reply during a dive. Try the same conversation on a snowy ridge, after a battle, or with a creature you’ve only just met. What a companion notices depends on where you are, how it feels and what you’ve lived through together.</p>
        <p>Wildz is a free, open-world creature collecting game. Play in a browser on your phone or computer. You can start exploring without an app store or a purchase.</p>
      </section>
      <section id="changes">
        <p className={styles.label}>01 &nbsp; / &nbsp; Companion calls</p>
        <h2>Keep walking. Stay on the line.</h2>
        <p>Hold Talk to speak and release to send. Tap it to type, or choose the handset to see your companion face to face. Minimize the call and head back down the trail together. Your companion’s voice draws on its inherited traits, and its expression moves with the sound.</p>
        <p>Your camera is optional. You can always use text. Voice input depends on your browser and microphone permission.</p>
      </section>
      <section>
        <p className={styles.label}>02 &nbsp; / &nbsp; Exploration</p>
        <h2>The way home can change.</h2>
        <p>Climb above the trees and watch clouds roll across the ridge. Follow the water to Fernveil Falls. A companion that can fly opens one route. A swimmer opens another. Conditions change with the Kai calendar, and your crew can react to the cold, the depth and the places you discover.</p>
      </section>
      <section>
        <p className={styles.label}>03 &nbsp; / &nbsp; Base building</p>
        <h2>Give the journey a home.</h2>
        <p>Describe a shelter in Create or lay out the pieces yourself. Check the cost against the timber and stone you gathered, turn the plan to face the view and start with a section you can afford. Plant a garden, harvest food and rest in a bed you placed.</p>
      </section>
      <section>
        <p className={styles.label}>04 &nbsp; / &nbsp; Creature cards</p>
        <h2>Keep the one you met.</h2>
        <p>Train, battle and raise a family. Save a verified creature card from your Vault and carry its recorded history with it. Share a public card link to show a friend. Your private Identity Record restores your account and belongs somewhere safe.</p>
        <p>Open Market from the trail to browse cards and offers. An estimated dollar value and a seller’s asking price can differ. Live listings, trades and payments require a connection.</p>
      </section>
      <section>
        <p className={styles.label}>05 &nbsp; / &nbsp; Returning explorers</p>
        <h2>Pick up where you left off.</h2>
        <p>Look for your saved outfit on your explorer and your photo in the HUD. Open Wallet → Ledger → Purchases for your Studio history. Take a larger crew into Build with less work up front. Movement now checks nearby explorers, and long journeys save progress in smaller batches.</p>
        <p><a href="https://github.com/kojibai/wildz.quest/blob/main/docs/release/v12.0.0.md">Full release notes and version history ↗</a></p>
        <Link className={styles.play} href="/" prefetch={false}>Enter the world <span aria-hidden>→</span></Link>
      </section>
    </article>
  </main>;
}
