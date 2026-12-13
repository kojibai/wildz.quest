import QRCode from "qrcode";
import { emptyAdventureCondition } from "./adventure/card-condition";
import { projectCreatureCapabilityIdentity, projectCreatureRuntimeCapabilities } from "./creature-capability-identity";
import {creatureForm} from "./creature-catalog";
import {cardOrigin, oddsLabel} from "./wilds-rarity";
import {cardStock,wildsCardFoil} from "./wilds-card-foil";
import {projectWildsCardFinish,renderWildsCollectibleArt} from "./wilds-collectible-art";
import {wildsCardArtwork} from "./wilds-card-artwork";
import {inheritedCreatureColor} from "./wilds-inherited-color";
import {currentCreatureHistoryProjection} from "./living-card-proof";
import {isLivingCardAsset} from "./living-card-types";
import {projectLivingCardStory} from "./living-card-dossier";
import {portableCardStatusLabel,type PortableCardAsset} from "./portable-card";
import {standaloneCardUrl} from "./card-url";
import {WILDZ_PRODUCT} from "../../lib/wildz/product";

/** The shared deterministic artwork of the complete card. No identity session,
 * publication, network lookup, artifact opening or private export is involved. */
function xml(value: string | number) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function statRow(label: string, value: number, x: number, color: string) {
  return `<g transform="translate(${x} 0)"><rect width="116" height="70" rx="18" fill="#071c26" fill-opacity=".88" stroke="${xml(color)}" stroke-opacity=".55"/><text x="58" y="26" text-anchor="middle" fill="#8da9b3" font-family="system-ui,sans-serif" font-size="15" font-weight="700" letter-spacing="1.5">${label}</text><text x="58" y="55" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="27" font-weight="850">${value}</text></g>`;
}

function svgTextTspans(text: string, options: { x: number; lineHeight: number; maxChars: number; maxLines: number }) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  while (words.length && lines.length < options.maxLines) {
    const word = words.shift()!;
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= options.maxChars || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line && lines.length < options.maxLines) lines.push(line);
  if (words.length && lines.length) {
    const last = lines.length - 1;
    lines[last] = `${lines[last]!.slice(0, Math.max(1, options.maxChars - 1)).trimEnd()}…`;
  }
  return lines.map((value, index) => `<tspan x="${options.x}" dy="${index === 0 ? 0 : options.lineHeight}">${xml(value)}</tspan>`).join("");
}

function premiumQrSvg(value: string, x: number, y: number, accent: string) {
  const size = 66;
  const qr = QRCode.create(value, { errorCorrectionLevel: "L" });
  const modules = qr.modules.size;
  const quiet = 4;
  const cell = size / (modules + quiet * 2);
  const path: string[] = [];
  for (let row = 0; row < modules; row += 1) {
    for (let col = 0; col < modules; col += 1) {
      if (qr.modules.get(row, col)) path.push(`M${(x + (col + quiet) * cell).toFixed(3)} ${(y + (row + quiet) * cell).toFixed(3)}h${cell.toFixed(3)}v${cell.toFixed(3)}h-${cell.toFixed(3)}z`);
    }
  }
  return `<g id="card-qr" aria-label="QR link to standalone card page" data-premium-qr="true" data-module-grid="crisp-vector" data-qr-size="${size}"><rect x="${x - 3}" y="${y - 3}" width="${size + 6}" height="${size + 6}" rx="9" fill="#031018" stroke="${xml(accent)}" stroke-opacity=".58"/><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="5" fill="#fff"/><path d="${path.join("")}" fill="#07141c" shape-rendering="crispEdges"/><circle cx="${x + size - 3}" cy="${y + 3}" r="2" fill="${xml(accent)}"/></g>`;
}

export function renderWildsCardSvg(asset: PortableCardAsset, options: { origin?: string } = {}) {
  const form = creatureForm(asset.manifest.formId);
  if (!form) throw new Error("wilds_card_form_unknown");
  const stats = asset.manifest.stats;
  const base = asset.manifest.variant.traits.palette;
  const palette = {primary: inheritedCreatureColor(base.primary), accent: inheritedCreatureColor(base.accent)};
  // Reuse immutable live portraits. A mutable import may change between calls.
  const heartboundArt = Object.isFrozen(asset) ? wildsCardArtwork(asset)
    : renderWildsCollectibleArt(asset, {width:640,height:405});
  const stock = cardStock(form);
  const foil = wildsCardFoil(asset.proof.digest, form, projectWildsCardFinish(asset).events);
  const progress = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset) : null;
  const level = progress?.level ?? 1;
  const statRows = [
    statRow("HEALTH", stats.health, 0, palette.primary),
    statRow("POWER", stats.power, 126, palette.accent),
    statRow("GUARD", stats.guard, 252, palette.primary),
    statRow("SPEED", stats.speed, 378, palette.accent),
    statRow("BOND", progress?.bond ?? stats.bond, 504, palette.primary)
  ].join("");
  // Export only the carried progression. Temporary session fatigue stays in gameplay.
  const [abilityOne, abilityTwo] = projectCreatureRuntimeCapabilities(
    projectCreatureCapabilityIdentity(asset), emptyAdventureCondition(asset.id)
  ).abilities;
  const story = projectLivingCardStory(asset).excerpt;
  const cardPath = standaloneCardUrl(asset.id, options.origin ?? WILDZ_PRODUCT.origin);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="750" height="1050" viewBox="0 0 750 1050" role="img" aria-labelledby="title description">
  <title id="title">${xml(asset.manifest.name)} Wilds card</title><desc id="description">Level ${level}, Stage ${asset.manifest.stage} ${xml(asset.manifest.rarity)} portable Receiz card. One of one. ${xml(story)}</desc>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${stock.paper}"/><stop offset=".55" stop-color="#06131b"/><stop offset="1" stop-color="${stock.paper}"/></linearGradient>
    <linearGradient id="alloy" x1="0" y1="0" x2=".9" y2="1">
      ${stock.stops}
    </linearGradient>
    <linearGradient id="silk" x2="1" y2=".5"><stop stop-color="#fff2be"/><stop offset=".48" stop-color="#fff"/><stop offset="1" stop-color="#ffe3a3"/></linearGradient>
    <clipPath id="art"><rect x="55" y="164" width="640" height="405" rx="35"/></clipPath>
  </defs>
  <rect x="12" y="12" width="726" height="1026" rx="50" fill="url(#bg)" stroke="url(#alloy)" stroke-width="16"/>
  <svg x="21" y="21" width="708" height="1008">${foil}</svg>
  <rect x="35" y="35" width="680" height="980" rx="34" fill="none" stroke="url(#alloy)" stroke-opacity=".65" stroke-width="2"/>
  <path d="M55 138H355M395 138H695" stroke="url(#alloy)" stroke-width="3"/>
  <path d="M375 124Q378 135 391 138Q378 141 375 152Q372 141 359 138Q372 135 375 124ZM338 138l5-5 5 5-5 5ZM402 138l5-5 5 5-5 5Z" fill="#ffecb2"/>
  <text x="58" y="103" fill="url(#silk)" font-family="system-ui,sans-serif" font-size="${Math.max(20,Math.min(54,Math.floor(540/(Math.max(1,asset.manifest.name.length)*.6))))}" font-weight="900">${xml(asset.manifest.name)}</text>
  <text x="692" y="75" text-anchor="end" fill="#ffe7a8" font-family="system-ui,sans-serif" font-size="18" font-weight="800">STAGE ${asset.manifest.stage}</text>
  <text x="692" y="102" text-anchor="end" fill="#ffe7a8" font-family="system-ui,sans-serif" font-size="18" font-weight="800">LV. ${level}</text>
  <g aria-label="One of one" data-edition="1/1">
    <rect x="642" y="110" width="50" height="20" rx="6" fill="#171b1e" stroke="#e6d3a4" stroke-opacity=".72"/>
    <text x="667" y="125" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="800" letter-spacing="1" fill="#ffe6ae">1/1</text>
  </g>
  <text x="633" y="124" text-anchor="end" fill="#b9d1da" font-family="system-ui,sans-serif" font-size="14" font-weight="700">${xml(asset.manifest.cardNumber)}</text>
  <g clip-path="url(#art)"><g transform="translate(55 164)">${heartboundArt}</g></g>
  <rect x="55" y="164" width="640" height="405" rx="35" fill="none" stroke="url(#alloy)" stroke-width="5"/>
  <path d="M49 236V188Q49 158 82 158H130 M620 158H668Q701 158 701 188V236 M49 497V544Q49 575 82 575H130 M620 575H668Q701 575 701 544V497" fill="none" stroke="#fff0bd" stroke-width="2"/>
  <path d="M60 180L71 147 79 168 105 174 79 182 72 205ZM690 559L677 585 668 565 642 558 668 551 677 530Z" fill="url(#alloy)" stroke="#fff5ca"/>
  <path transform="translate(60 588)" d="${stock.crest}" stroke="${stock.light}" fill="none" stroke-width="2" stroke-linejoin="round"/>
  <text x="92" y="607" fill="${stock.light}" font-family="system-ui,sans-serif" font-size="16" font-weight="850" letter-spacing="1">${xml(form.rarity.toUpperCase())} · ${form.foil==="eternal" ? "HOLO" : xml(form.foil.toUpperCase())}</text>
  <text x="375" y="607" text-anchor="middle" fill="#e0ecec" font-family="system-ui,sans-serif" font-size="16" font-weight="700">${oddsLabel(form.rarity)}</text>
  <text x="692" y="607" text-anchor="end" fill="#d2e0e5" font-family="system-ui,sans-serif" font-size="15" font-weight="700">${cardOrigin(asset)} · ${xml(form.species)}</text>
  <g transform="translate(65 630)">${statRows}</g>
  <g data-card-lower="saved-story-split" transform="translate(65 727)">
    <g data-card-powers="left-half" data-column-width="300">
      <g><rect width="300" height="88" rx="22" fill="#0a202b" stroke="${xml(palette.primary)}" stroke-opacity=".52"/><text x="18" y="28" fill="#fff" font-family="system-ui,sans-serif" font-size="18" font-weight="850">${xml(abilityOne.descriptor.name)}</text><text x="280" y="28" text-anchor="end" fill="${xml(palette.accent)}" font-family="system-ui,sans-serif" font-size="18" font-weight="900">${abilityOne.currentPower}</text><text x="18" y="53" fill="#a9c2cb" font-family="system-ui,sans-serif" font-size="12">${svgTextTspans(abilityOne.descriptor.action, { x: 18, lineHeight: 16, maxChars: 38, maxLines: 2 })}</text></g>
      <g transform="translate(0 102)"><rect width="300" height="88" rx="22" fill="#0a202b" stroke="${xml(palette.accent)}" stroke-opacity=".52"/><text x="18" y="28" fill="#fff" font-family="system-ui,sans-serif" font-size="18" font-weight="850">${xml(abilityTwo.descriptor.name)}</text><text x="280" y="28" text-anchor="end" fill="${xml(palette.primary)}" font-family="system-ui,sans-serif" font-size="18" font-weight="900">${abilityTwo.currentPower}</text><text x="18" y="53" fill="#a9c2cb" font-family="system-ui,sans-serif" font-size="12">${svgTextTspans(abilityTwo.descriptor.action, { x: 18, lineHeight: 16, maxChars: 38, maxLines: 2 })}</text></g>
    </g>
    <g data-card-story="right-half" data-column-width="300" transform="translate(320 0)"><rect width="300" height="190" rx="22" fill="#0a202b" stroke="${xml(palette.accent)}" stroke-opacity=".52"/><circle cx="266" cy="28" r="16" fill="${xml(palette.primary)}" opacity=".16"/><path d="M256 28h20M266 18v20" stroke="${xml(palette.accent)}" stroke-width="2" stroke-linecap="round" opacity=".72"/><text x="20" y="31" fill="${xml(palette.accent)}" font-family="system-ui,sans-serif" font-size="13" font-weight="900" letter-spacing="1.6">LIVING STORY</text><text x="20" y="60" fill="#c7dbe2" font-family="system-ui,sans-serif" font-size="13">${svgTextTspans(story, { x: 20, lineHeight: 19, maxChars: 34, maxLines: 6 })}</text></g>
  </g>
  <text x="65" y="960" fill="#c4d6df" font-family="ui-monospace,monospace" font-size="12">${xml(asset.proof.digest)}</text>${premiumQrSvg(cardPath, 621, 927, palette.accent)}
  <text x="65" y="990" fill="#fff" font-family="system-ui,sans-serif" font-size="15" font-weight="750">RECEIZ WILDS · PORTABLE PROOF CARD</text><text x="600" y="990" text-anchor="end" fill="#aeffe1" font-family="system-ui,sans-serif" font-size="15" font-weight="850">${xml(portableCardStatusLabel(asset.status).toUpperCase())}</text>
</svg>`;
}
