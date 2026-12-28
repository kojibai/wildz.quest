import { WildzTrailer } from "../WildzTrailer";
import Link from "next/link";
import { WildzHomeLink } from "../WildzHomeLink";
import { WILDZ_PRODUCT } from "@/lib/wildz/product";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import { Workshop, DraftLab } from "./Workshop";
import css from "./worldmakers.module.css";

const title = "Wildz 14 — Worldmakers";
const description = "An unbounded 3D world in your browser. Raise a creature that remembers you, fight on the trail and turn a sentence into a home you can measure down to the millimetre.";
const path = "/guide/wildz-14";
const url = WILDZ_PRODUCT.origin + path;
const image = {url:"/social/wildz-14.jpg",alt:"Wildz 14 Worldmakers. An explorer and a companion above a forest waterfall."};
export const metadata = publicPageMetadata(title, description, path, image);
const source = "https://github.com/kojibai/wildz.quest/blob/main/docs/release/v14.0.0";
const publisher = { "@type": "Organization", name: "Wildz", url: WILDZ_PRODUCT.origin };
const study = WILDZ_PRODUCT.origin + "/releases/v14/study.json";
const graph = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Article", headline: title, description, url, datePublished: "2026-12-28",
      author: publisher, publisher, image: WILDZ_PRODUCT.origin + image.url, inLanguage: "en-US",
      about: { "@id": WILDZ_PRODUCT.origin + "/#game" }, hasPart: { "@id": url + "#measurements" } },
    { "@type": "VideoObject", name: "Why Here? — Wildz 14", description: "An explorer and a companion search for home across an unbounded world. A short film made with Wildz gameplay.",
      thumbnailUrl: WILDZ_PRODUCT.origin + "/films/why-here.webp", contentUrl: WILDZ_PRODUCT.origin + "/films/why-here.mp4",
      uploadDate: "2026-12-28", duration: "PT1M21S", inLanguage: "en", caption: WILDZ_PRODUCT.origin + "/films/why-here.en.vtt" },
    { "@type": "VideoGame", "@id": WILDZ_PRODUCT.origin + "/#game", name: "Wildz", softwareVersion: "14.0.0",
      url: WILDZ_PRODUCT.origin, gamePlatform: "Web browser", isAccessibleForFree: true,
      genre: ["Open world", "Creature collecting", "Role-playing", "Sandbox building"],
      playMode: ["https://schema.org/SinglePlayer","https://schema.org/MultiPlayer"],
      releaseNotes: source + ".md" },
    { "@type": "Dataset", "@id": url + "#measurements", name: "Wildz 14 Worldmakers design study",
      creator: publisher, url: url + "#measurements", license: "https://github.com/kojibai/wildz.quest/blob/main/LICENSE",
      description: "Two locally generated designs compiled at three addresses each. Includes component dimensions, face contacts, plan digests and exact coordinate data from a controlled test.",
      distribution: { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: study } }
  ]
};

const chapters = [
  ["The wild", "Leave the trail in three dimensions.", "Read a mountain by its shadow. Watch pollen cross a clearing and follow the water down to the shore. Bring a climber for the rock face, a swimmer for the dive or a flier for the crossing. Below ground, open the underground map. With the right companion in the lead, tap a destination to teleport."],
  ["Companions", "Ask who remembers the way.", "Two explorers can find the same form in the same place and leave with different individuals. Inherited traits shape a companion’s looks and voice. Raise a family, train a crew, or call one creature face to face. Try a private nickname. Ask about the last place you rested. Keep talking by text with your held companion when the signal drops."],
  ["Combat", "The clearing becomes the arena.", "Watch the approach. Time your footwork. Meet a wild opponent or duel another explorer in the field as the creatures close, strike and recover. Weaken a wild creature and send the capsule. Your profile keeps a battle record, with the details of held results one tap away."],
  ["Multiplayer", "Make the porch a starting line.", "Meet a friend, walk together with your companions in view, challenge them to a race or play Lantern 21. Share a map of the route. Give an eligible creature from the Vault and its history goes with it. The next keeper gets the individual you raised."],
  ["Life at home", "Stay long enough to grow something.", "Put a bed inside. Start a garden. Keep food in reach. Change your look in Explorer Studio and wear your wings into flight. At night, tap your sleeping explorer to enter Dream Flight. Clear nine gates and bring a vision back to Mission."],
  ["Field journal", "Keep the sound of the place.", "Tune Wildz Radio to a station or make a playlist. Take a photograph and add your voice. Your private journal can remember the song and the second you heard it. Choose the pages for a book, carry it as a PNG and share it with someone nearby. The rest of your journal stays private."],
];

export default function Worldmakers() {
  return <main className={css.page}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(graph)}} />
    <nav aria-label="Wildz"><WildzHomeLink/><Link prefetch={false} href="/guide">Field guide</Link><a href="#trailer">Watch the film ↓</a></nav>
    <article>
      <header className={css.hero}>
        <div>
          <p className={css.eyebrow}>Wildz &nbsp; / &nbsp; Version 14.0.0</p>
          <h1>Worldmakers</h1>
          <p className={css.lead}>An unbounded world.<br/>Inside a browser.</p>
          <p>Raise a creature that remembers you. Cross a continent together. Tell your crew what to build when you get there.</p>
          <Link prefetch={false} href="/" className={css.play}>Play Wildz free <span aria-hidden>→</span></Link>
        </div>
      </header>
      <div className={css.body}>
        <WildzTrailer film="why-here"/>
        <div className={css.jump}>
          <a href="/releases/v14/Wildz-14-Press-Kit.pdf">Press kit · PDF</a>
          <a download href="/films/why-here.mp4">Download film · MP4</a>
          <a href="#lab">Try the Builder</a>
        </div>
        <section className={css.opening}>
          <p className={css.eyebrow}>The world so far &nbsp; / &nbsp; December 2026</p>
          <h2>We gave the world a memory.<br/>Then we removed the edge.<br/><em>Now draw the plans.</em></h2>
          <p><Link prefetch={false} href="/guide/wildz-12">Wildz 12</Link> gave your companion a voice and a shared past.
            {" "}<Link prefetch={false} href="/guide/wildz-13">Wildz 13</Link> took a map that already covered a trillion square kilometres and opened the way beyond it.</p>
          <p>In Wildz 14, you can stop on a ridge, describe a stone cabin in your own words, inspect its parts and build it with your creatures. A friend can find you there. A creature’s history can travel with its card. And the drawing of your front porch can leave the game as a file a designer knows how to open.</p>
          <div className={css.jump}><a href="#world">Explore the game</a><a href="#plans">Take apart a home</a><a href="#measurements">See the numbers</a></div>
        </section>
        <section id="world">
          <p className={css.eyebrow}>One explorer &nbsp; / &nbsp; One continuous journey</p>
          <h2>How much adventure fits in a tab?</h2>
          <div className={css.chapters}>{chapters.map(([label, heading, text],i)=><div key={label}>
            <p className={css.eyebrow}>0{i+1} &nbsp; {label}</p><h3>{heading}</h3><p>{text}</p>
          </div>)}</div>
        </section>
        <section id="plans">
          <p className={css.eyebrow}>Inside the Builder &nbsp; / &nbsp; Freeform generation</p>
          <h2>One sentence.<br/><em>Forty-two parts.</em></h2>
          <p>Ask for stone walls, timber trim and two planters flanking the door. Wildz works out a floor, an opening, a bed, two posts and a beam. It fits the planters to either side so you can still walk in. Change the words and the parts change with them.</p>
          <p>Lift the roof below. Select a part on the drawing or in the list. Follow a contact to the piece it touches. These illustrations use the dimensions from the actual Wildz workshop exports.</p>
          <Workshop/>
          <p>Take the left porch post, P0017. Its top measures 160 × 160 mm. All <strong>25,600 mm²</strong> touch the cap. Follow the cap to the beam and the contact grows to <strong>48,000 mm²</strong>. Both faces appear in the downloaded drawings.</p>
          <p className={css.note}>The diagrams show part envelopes and an adjustable roof offset. The ZIP includes the measured plan, parts, 3MF model, nominal DXF profiles and contact drawings. The cabin scan flags three pieces with no flat contact directly underneath. These files are for design review. Physical construction needs independent engineering.</p>
        </section>
        <section id="lab">
          <p className={css.eyebrow}>Try it here &nbsp; / &nbsp; Local design lab</p>
          <h2>What would you build?</h2>
          <p>Change the dimensions. Ask for a table six feet and six inches wide. Try a timber home with two beds. The same local design planner used in Wildz turns supported English descriptions into measured geometry in your browser.</p>
          <DraftLab/>
          <p className={css.note}>This demo runs on an empty test site. Your words stay in this tab. It uses no account, spends no materials and creates no world placement. In the game, your crew, supplies, terrain and available space all matter.</p>
        </section>
        <section id="measurements">
          <p className={css.eyebrow}>The engineering &nbsp; / &nbsp; Field and lab results</p>
          <h2>A 301-digit region.<br/><em>One micrometre apart.</em></h2>
          <p>We compiled the cabin and pavilion near the starting origin. We compiled them again in a region numbered 10<sup>300</sup> on one axis and −10<sup>300</sup> on the other. Then we moved each draft one millionth of a metre and compiled it a third time.</p>
          <p>All six plans verified after copying. Every location had a distinct plan digest. Every part, face contact and resource count matched its design at the starting origin. The game keeps the huge region number separate from the small local offset. That lets the address preserve a difference far smaller than a pixel.</p>
          <p className={css.note}>This experiment checks the address and compiler. Rendering and physical fabrication have their own precision limits.</p>
          <div className={css.numbers}>
            <div><strong>113</strong>Flat face contacts across the two Wildz 14 workshop examples. Inspect every pair in the data.</div>
            <div><strong>0.5 m</strong>Distance between an iPhone and a Mac meeting at a 41-digit coordinate in a Wildz 13 local test.</div>
            <div><strong>1,048,576</strong>Synthetic cards verified in one Vault PNG in the Wildz 13 lab. A separate ordinary import opened 50,001.</div>
            <div><strong>1,000</strong>Cards restored in offline browser checks on the Receiz v132 upgrade, with movement and the same explorer.</div>
          </div>
          <div className={css.jump}><a href="/releases/v14/release.json">Release data · JSON</a><a href="/releases/v14/study.json">Open the data · JSON</a><a href={source+"-qualification.md"}>Methods and limits ↗</a><a href={source+".md"}>Full release notes ↗</a></div>
        </section>
        <section>
          <p className={css.eyebrow}>Free to play &nbsp; / &nbsp; Mobile and desktop</p>
          <h2>Somewhere out there is a place you’ll call Home.</h2>
          <p>Open Wildz in a browser with WebGL. Tap the ground to scan. Follow a signal. When you’re ready to take your world to another device, open your portrait and choose <strong>Save game</strong>. Keep the original Identity Record private.</p>
          <Link prefetch={false} href="/" className={css.play}>Enter Wildz <span aria-hidden>→</span></Link>
          <p className={css.note}>Optional purchases and connected features require their services. Install the voice pack for local speech. Microphone recognition varies by browser.</p>
        </section>
      </div>
    </article>
  </main>;
}
