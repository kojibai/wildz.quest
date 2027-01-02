import { WildzTrailer } from "./WildzTrailer";
import Link from "next/link";
import { Radio } from "lucide-react";
import { WildzHomeLink } from "./WildzHomeLink";
import { publicPageMetadata } from "@/lib/wildz/search-metadata";
import styles from "./reader.module.css";

export const metadata = publicPageMetadata("How to Play Wildz — Creature Collecting & Building", "Start your free browser adventure in Wildz. Learn to explore, find creature companions, harvest resources, build a home, and save your progress.", "/guide");

export default function GuidePage() {
  return <main className={styles.page}>
    <nav aria-label="Site navigation"><WildzHomeLink /><Link prefetch={false} href="/about">About the game</Link><Link prefetch={false} href="/laws">World law</Link></nav>
    <header><p className={styles.eyebrow}>THE EXPLORER’S FIELD GUIDE</p><h1>A world to explore.<br />A companion to remember.</h1><p>Wildz is a free creature-collecting adventure you play in your browser. Explore the world, meet living companions, and make a place of your own.</p><Link prefetch={false} className={styles.play} href="/">Play Wildz →</Link></header>
    <WildzTrailer film="first-steps" />
    <section id="save-and-restore">
      <h2>Save your game and sign back in</h2>
      <p><strong>On your current device</strong> tap your portrait in the upper left, then <strong>Save game</strong>. Choose Save to Files or Download Identity Record when offered. Check that the file is in your chosen folder or Downloads before switching devices. Keep it private. Anyone with this file can access your explorer.</p>
      <p><strong>To sign back in</strong> open Wildz, tap the portrait, choose <strong>Restore</strong> and select the original Identity Record. Wait for confirmation and check your handle and Card Vault.</p>
      <details><summary>Why am I seeing a new Level 1 explorer?</summary><p>A new browser or home screen app can open a separate explorer. If you still have access to the original one, save it there first. Then restore that file where you want to play. Save any other explorer you want to keep before switching.</p></details>
      <details><summary>What if Save game didn’t finish or I can’t find my file?</summary><p>Keep the original app and its data intact. Check Files or Downloads. If a download link appears under the buttons, use it. Otherwise reconnect and try Save game again. A screenshot, public profile link or creature card cannot sign you back in.</p></details>
      <details><summary>What if I paid and my styles haven’t appeared?</summary><p>Check your handle, reconnect and open Style explorer with the same buyer. Resume the paid order if prompted. You can keep browsing while available originals return, even from an older save. Don’t pay for the same order again.</p></details>
    </section>
    <section><h2>Wildz 15 · In Motion</h2><p>Ease into a walk, sprint through a cave mouth and let your last move shape the next dream. <Link prefetch={false} href="/guide/wildz-15">See what changed in Wildz 15 →</Link></p></section>
    <section><h2>Wildz 14 · Worldmakers</h2><p>One unbounded world in a browser. Dive with a companion, duel on the trail, keep a field journal and describe the home you want to build. <Link prefetch={false} href="/guide/wildz-14">Open Worldmakers and try the local design lab →</Link></p></section>
    <section><h2>Wildz 13 · Unbounded</h2><p>Explore a world with no last region, chat with your creature offline and fly together in your dreams. <Link prefetch={false} href="/guide/wildz-13">Explore the update</Link></p></section>
    <section><h2>Wildz 12 · A World That Remembers</h2><p>Call your companion from the trail, build a shelter together and carry your shared history to another device. <Link prefetch={false} href="/guide/wildz-12">See what’s new in Wildz 12 →</Link></p></section>
    <section aria-labelledby="first-steps"><h2 id="first-steps">Your first adventure</h2><ol>
      <li><h3>Explore and follow a signal</h3><p>Use the movement controls to travel. Watch the world map, mission panel, and nearby discoveries for places to investigate. On mobile, hold and drag the movement pad; on desktop, use the movement controls shown in the game.</p></li>
      <li><h3>Meet a creature companion</h3><p>Look for companion signals as you explore. Your collected creatures appear in the Companion Vault. Open a card to see its abilities, stats, and carried history, then choose a companion for your next outing.</p></li>
      <li><h3>Gather and build</h3><p>Find ready trees and stone sources, use the matching gathering ability, and open Build to see what your materials can make. Start with a small place you can return to, then expand as you explore.</p></li>
      <li><h3>Care for your companions</h3><p>Pay attention to your companion’s condition and abilities. Rest at camp when you need to recover. Training, bonding, and exploration give you different ways to spend time together.</p></li>
    </ol></section>
    <section id="field-notes">
      <h2>Beyond your first capture</h2>
      <details><summary>How do I find my next goal or get back home?</summary><p>Tap Mission at the top for your next objective. Tap the small map to open the atlas. Check the “You are here” marker, follow the shaded trail back, or note your home’s X and Z coordinates before you head out.</p></details>
      <details><summary>How do I capture a creature and change my crew?</summary><p>Tap the ground, then move and scan again. A warmer signal means you’re getting closer. In battle, get the wild creature down to 30% health or less and tap Capture now. Open the W menu and choose Card Vault to inspect your cards. Tap the paw while standing still to manage your crew and check their abilities.</p></details>
      <details><summary>Can I talk to my creature or play without signal?</summary><p>Tap the speech bubble and type, or use the phone icon for a call. If the game and your creature’s card are already on this device, text chat works offline. Install the voice pack for local speech. Live visits and purchases need a connection.</p></details>
      <details><summary>Why can’t I fly or gather materials yet?</summary><p>Check the abilities of the companions you brought. Bring a flyer to use Flight. For timber, move near a ready tree and use Gather timber. Check the Satchel in the W menu for supplies. Rest a tired crew before asking them to work again.</p></details>
      <details><summary>How do I build my first home?</summary><p>Open Create and describe a small shelter. Send the request to preview it. Check the materials, move or rotate the plan, then select Build here when the spot is clear. Start small if you’re short on timber or stone.</p></details>
      <details><summary>What happens when I sleep?</summary><p>Open the clock and choose Sleep here on dry ground. Tap your sleeping explorer with a companion selected. Drag or steer with the arrow keys, fly through gates, and call your companion for cover. Clear nine gates for a vision. When you wake, check Mission for ideas you can use in the world.</p></details>
      <details><summary>How do I play with friends?</summary><p>Use Share Wildz invite to invite a friend. When you’re together, try a race or a duel. To show someone your explorer without giving them access, use Share or Copy in Profile.</p></details>
      <details id="nearby">
        <summary>Can I share a trail or a keepsake without signal?</summary>
        <p>Open a world or cave map, a book from your Library, or a field print. When you’re offline and the file is ready, look for <Radio size={17} color="#80ebca" aria-label="the nearby icon" />. On a phone it takes the place of the usual share or save symbol. Choose your friend in the device’s sharing menu if nearby sharing is available.</p>
        <p>Your friend can use <strong>Import</strong> in the atlas to add your discoveries or <strong>Collect</strong> in the journal Library to keep a copy. If you don’t see a nearby option, save the original file and send it later. Keep your Identity Record private.</p>
        <details className={styles.technical}>
          <summary>Advanced · Pair devices for public Receiz history</summary>
          <p>Only use this if you already have a public Ledger Original and want to carry verified history between devices. Playing, updating, restoring your explorer and sharing game files all work independently of this tool.</p>
          <p>Save the tool on both devices before going offline. Open the saved file in a compatible browser on each device and join the same Wi-Fi. Open your public Original, choose <strong>Invite</strong> and exchange the invitation and reply privately. Compare the codes on both screens before approving.</p>
          <p><strong>Send history</strong> shares every public Ledger Original and standalone KaiSigil held in the tool. Both people must agree. The tool runs separately from Wildz and can’t restore a save or approve a trade.</p>
          <a href="/guide/local-kai" download="receiz-local-kai.html">Save the Receiz pairing tool ↓</a>
        </details>
      </details>
      <details><summary>Where do I change my look?</summary><p>Tap your portrait, then Style explorer. Try pieces on and check Owned before you buy. Purchases are optional. With a flying companion, equipped custom wings flap in flight.</p></details>
    </section>
    <section><h2>Questions before you play</h2>
      <details open><summary>Is Wildz free to play?</summary><p>Yes. You can enter Wildz and explore for free in a compatible browser. Marketplace listings and transfers are separate actions; you do not need to buy a card to start exploring.</p></details>
      <details><summary>Can I play on my phone?</summary><p>Wildz includes touch controls for mobile browsers and desktop controls for computers. Use an up-to-date browser with JavaScript and WebGL support. Performance depends on your device.</p></details>
      <details><summary>Do I need to install anything?</summary><p>No app-store download is required to open the browser game. If your browser offers installation, you can add Wildz to your home screen.</p></details>
      <details><summary>Is this a virtual pet game or a building game?</summary><p>Wildz combines creature collecting and companionship with exploration, resource gathering, and building. You can focus on your companions, a home, or your next discovery.</p></details>
    </section>
    <footer><Link prefetch={false} href="/">Enter the world</Link><Link prefetch={false} href="/about">About Wildz</Link><Link prefetch={false} href="/laws">Read the world law</Link></footer>
  </main>;
}
