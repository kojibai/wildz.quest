import { WildzTrailer } from "../WildzTrailer";
import Link from "next/link";
import { WildzHomeLink } from "../WildzHomeLink";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import styles from "../wildz-12/release.module.css";
import edition from "./unbounded.module.css";

const title = "Wildz 13 — Unbounded";
const description = "Walk beyond the old trillion-square-kilometre map. Build a neighborhood, video call your creature, chat offline and fly together in your dreams.";
const path = "/guide/wildz-13";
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
      <WildzHomeLink />
      <Link href="/guide" prefetch={false}>Field guide</Link>
      <a href="#changes">What’s new ↓</a>
    </nav>
    <article>
      <header>
        <div>
          <p className={styles.label}>Version 13.0.0 &nbsp; / &nbsp; December 2026</p>
          <h1 className={edition.title} aria-label={title}><em>Unbounded</em></h1>
          <p>The old map covered a trillion square kilometres. We removed the edge.</p>
          <Link className={styles.play} href="/" prefetch={false}>Play Wildz free <span aria-hidden>→</span></Link>
        </div>
      </header>
      <WildzTrailer film="no-last-region" />
      <section className={styles.intro} id="changes">
        <p className={styles.label}>Beyond the old boundary</p>
        <blockquote>Where the world used to end, you can build a town.</blockquote>
        <p>The last map measured a million kilometres on each side. That’s nearly 2,000 times the <a href="https://science.nasa.gov/moon/by-the-numbers/">surface area of Earth</a>. Now there’s no last region. Follow the shaded trail on your atlas and you can come back to the exact deck you built out there.</p>
        <p>Follow a waterfall down to a stream. Watch animals find a way around the cliffs. Keep exploring and you’ll keep finding creatures. Even if a friend finds the same form beside you, the two of you can bring home different individuals.</p>
      </section>
      <section>
        <p className={styles.label}>01 &nbsp; / &nbsp; On the line</p>
        <h2>Video call your creature on the walk home.</h2>
        <p>Tell your companion a private nickname. Watch its face react. Talk about a place you rested or a race you ran together. Minimize the call and keep walking, or hold Talk like a walkie-talkie.</p>
        <p>Lose signal? With the game and your creature’s card already on your device, you can still type and get fresh answers offline. Try asking how to start a fire. Gather kindling, then ask “And then?” Your companion can tell what you’ve done.</p>
        <p>Install the voice pack for local speech. Microphone recognition depends on your browser.</p>
      </section>
      <section>
        <p className={styles.label}>02 &nbsp; / &nbsp; Neighbors</p>
        <h2>Turn the porch into a starting line.</h2>
        <p>Bring your crew, raise a roof and plant a garden. You can leave Build while your placement saves. Inside, the light softens and the sound of the weather changes.</p>
        <p>Invite a friend to play Lantern 21, race the trail, ask for a rematch or duel in the field. Form a walking pack and head out together. Change companions while standing still and your friends can see who’s coming along.</p>
      </section>
      <section>
        <p className={styles.label}>03 &nbsp; / &nbsp; Dream Flight</p>
        <h2>Fall asleep. Take off.</h2>
        <p>Tap your sleeping explorer. Your companion and the moment on the Kai clock shape the flight. Six skies await, from the Opal Sea to the Sunken Sun. Drag or use the arrow keys to steer. Gather healing starlight and call your creature for cover when enemies close in.</p>
        <p>Clear nine gates for a vision. Fly on until you choose to wake or lose the run. Then open Mission. That garden or arch you dreamed about can become your next building project.</p>
      </section>
      <section>
        <p className={styles.label}>04 &nbsp; / &nbsp; Explorer Studio</p>
        <h2>Let them see you coming.</h2>
        <p>Open Style explorer. Flip through 13 categories inspired by your explorer and creatures. Try a Celestial or Sovereign set, spin it around and make it yours piece by piece. Friends can see the finished look. Bring a flying companion and the wings you wear flap in flight. Higher tiers can keep you airborne longer.</p>
        <p>Studio purchases are optional. If delivery is interrupted after payment, reopen Studio with the same buyer. Keep browsing as your order recovers. The same account can recover available originals after restoring an older Identity Record.</p>
      </section>
      <section>
        <p className={styles.label}>05 &nbsp; / &nbsp; Field tests</p>
        <h2>One image. A million creatures.</h2>
        <p>We packed more than a million distinct test cards into a single Vault image, closed the file and asked a separate process to check every card in order. Here’s what held up in the lab.</p>
        <dl className={edition.figures}>
          <div><dt>1,048,576</dt><dd>Synthetic cards verified in one image. The full importer separately opened 50,001.</dd></div>
          <div><dt>0.5 m</dt><dd>Distance between an iPhone and a Mac meeting at a 41-digit coordinate in a local test.</dd></div>
          <div><dt>500,000</dt><dd>Simulated walking checks across 26 regions. Nobody lost their walking partner.</dd></div>
          <div><dt>10,000</dt><dd>Distinct verified creatures across 1,000 test locations. Every replay found the same individual.</dd></div>
        </dl>
        <p><a href="https://github.com/kojibai/wildz.quest/blob/main/docs/release/v13.0.0-qualification.md">See the tests and their limits ↗</a></p>
        <p><a href="https://github.com/kojibai/wildz.quest/blob/main/docs/release/v13.0.0.md">Read the full release notes ↗</a></p>
        <Link className={styles.play} href="/" prefetch={false}>Enter the world <span aria-hidden>→</span></Link>
      </section>
    </article>
  </main>;
}
