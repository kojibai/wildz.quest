import { encodeWildsCanvasPng } from "./wilds-canvas-png";
import { embedPortableCardBlob, embedPortableVaultInPng, embedRoamingCardInPng } from "./portable-vault-png";
export {
  type PortableVaultPngProof, type WildzProofAppendV1, type EmbeddedReceizProofObject, type PreparedPortableVaultPng,
  withWildzPngPayloadChunk, readWildzPngPayloadChunks, readReceizProofObjectFromPng, embedReceizProofObjectInPng,
  readWildzProofAppendsFromPng, readWildzPlayerVaultAppendFromPng,
  embedPortableCardBlob, embedPortableCardInPng, embedRoamingCardInPng, embedPortableVaultInPng,
  withPreparedPortableVaultPng, createRetainedPortableVaultWriter, readPortableVaultFromPng,
  readWildzRestoreSections, readVerifiedWildzPlayerVaultSections, verifyPortableVaultPng
} from "./portable-vault-png";
import { vaultBaseDigest } from "./vault-source-blocks";
import { canonicalPortableCardJson, sha256PortableBasis, verifyAnyWildsCard, type PortableCardAsset } from "./portable-card";
import type { WildsPlayerVaultPayload } from "./wilds-player-vault";
import {downloadBlob, portableCreatureFilename, usesMobileFilePicker} from "./card-download";
export {downloadBlob, portableCreatureFilename} from "./card-download";
import {renderWildsCardSvg} from "./card-svg";
import {standaloneCardUrl} from "./card-url";
export {renderWildsCardSvg} from "./card-svg";
export {standaloneCardUrl} from "./card-url";
export { readPortableCardFromPng, verifyPortableCardPng } from "./portable-card-png-proof";
import type { WildzGameImageKind } from "../../lib/receiz/wildz-game-image-export";
import { wildzSealedDownloadFilename } from "../../lib/receiz/wildz-sealed-document";
import { parseWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import {
  requireGloballyAvailablePublicWildsCard
} from "./public-card-registry";
import { WILDZ_PRODUCT } from "../../lib/wildz/product";
import {
  cardArtifactFingerprint,
  type PreparedCardArtifact
} from "./prepared-card-artifact";

export type { PortableCardPngProof } from "./portable-card-png-proof";

export type WildsCardSendTarget =
  | { kind: "receiz-username"; value: string; label: `@${string}` }
  | { kind: "email"; value: string; label: string };

export type WildsCardSendDraft = {
  target: WildsCardSendTarget;
  url: string;
  title: string;
  text: string;
  href: string;
  filename: string;
};

function xml(value: string | number) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function normalizeWildsCardSendTarget(value: string): WildsCardSendTarget | null {
  const normalized = value.trim().replace(/^mailto:/i, "");
  if (!normalized) return null;
  const email = normalized.toLowerCase();
  if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return { kind: "email", value: email, label: email };
  }
  const coordinate = parseWildzPlayerCoordinate(normalized);
  return coordinate
    ? { kind: "receiz-username", value: coordinate.actorId, label: `@${coordinate.actorId}` }
    : null;
}

export function createWildsCardSendDraft(
  asset: PortableCardAsset,
  targetValue: string,
  origin: string
): WildsCardSendDraft {
  if (!verifyAnyWildsCard(asset).ok) throw new Error("wilds_card_proof_invalid");
  const target = normalizeWildsCardSendTarget(targetValue);
  if (!target) throw new Error("wilds_card_send_target_invalid");
  const url = standaloneCardUrl(asset.id, origin);
  const title = `Wildz card: ${asset.manifest.name}`;
  const text = [
    `${target.label}, here is a verified Wildz Receiz proof object.`,
    `Open the attached Receiz-sealed artifact in Wildz, Receiz, or another v120-compatible application.`,
    `The sealed proof object and its append-only ownership history remain the authority.`,
    `Standalone card link: ${url}`,
    `Card: ${asset.id}`
  ].join("\n");
  const mailto = target.kind === "email"
    ? `mailto:${encodeURIComponent(target.value)}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`
    : `https://receiz.com/${encodeURIComponent(target.value)}`;
  return {
    target,
    url,
    title,
    text,
    href: mailto,
    filename: `${portableCreatureFilename(asset.manifest.name)}.receized`
  };
}

export function renderWildsVaultSvg(assets: PortableCardAsset[]) {
  const verified = assets.filter((asset) => verifyAnyWildsCard(asset).ok);
  if (!verified.length || verified.length !== assets.length) throw new Error("wilds_vault_cards_invalid");
  const featured = verified.slice(0, 12);
  const tiles = featured.map((asset, index) => {
    const palette = asset.manifest.variant.traits.palette;
    const col = index % 4;
    const row = Math.floor(index / 4);
    const x = 62 + col * 270;
    const y = 246 + row * 190;
    return `<g transform="translate(${x} ${y})"><rect width="238" height="156" rx="24" fill="#102733" stroke="${xml(palette.accent)}" stroke-width="3"/><circle cx="54" cy="62" r="35" fill="${xml(palette.primary)}"/><circle cx="54" cy="62" r="47" fill="none" stroke="${xml(palette.glow)}" stroke-opacity=".5"/><text x="104" y="50" fill="#fff" font-family="system-ui,sans-serif" font-size="19" font-weight="850">${xml(asset.manifest.name)}</text><text x="104" y="77" fill="#94b2bc" font-family="system-ui,sans-serif" font-size="13">STAGE ${asset.manifest.stage} · ${xml(asset.manifest.rarity.toUpperCase())}</text><text x="22" y="128" fill="${xml(palette.accent)}" font-family="ui-monospace,monospace" font-size="11">${xml(asset.manifest.variant.traits.visualFingerprint)}</text></g>`;
  }).join("");
  const vaultDigest = vaultBaseDigest(verified, asset => asset);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900" role="img" aria-labelledby="vault-title vault-description"><title id="vault-title">Receiz Wilds Vault</title><desc id="vault-description">A portable showcase containing ${verified.length} offline-verifiable creature cards.</desc><defs><radialGradient id="vault-bg"><stop stop-color="#153f4f"/><stop offset="1" stop-color="#06141d"/></radialGradient><linearGradient id="vault-line"><stop stop-color="#71e8c3"/><stop offset=".5" stop-color="#f7c948"/><stop offset="1" stop-color="#ff72bf"/></linearGradient></defs><rect width="1200" height="900" rx="54" fill="url(#vault-bg)"/><rect x="22" y="22" width="1156" height="856" rx="40" fill="none" stroke="url(#vault-line)" stroke-width="5"/><text x="62" y="86" fill="#71e8c3" font-family="system-ui,sans-serif" font-size="17" font-weight="850" letter-spacing="5">RECEIZ · PROOF-SEALED COLLECTION</text><text x="62" y="150" fill="#fff" font-family="system-ui,sans-serif" font-size="54" font-weight="900">WILDS VAULT</text><text x="1138" y="146" text-anchor="end" fill="#f7c948" font-family="system-ui,sans-serif" font-size="42" font-weight="900">${verified.length}</text><text x="1138" y="175" text-anchor="end" fill="#94b2bc" font-family="system-ui,sans-serif" font-size="14">SEALED CARDS</text>${tiles}${verified.length > featured.length ? `<text x="600" y="824" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif" font-size="18" font-weight="750">+ ${verified.length - featured.length} more cards sealed inside this image</text>` : ""}<text x="62" y="856" fill="#7896a1" font-family="ui-monospace,monospace" font-size="12">${xml(vaultDigest)}</text><text x="1138" y="856" text-anchor="end" fill="#71e8c3" font-family="system-ui,sans-serif" font-size="13" font-weight="800">OFFLINE RECOVERABLE · ONE IMAGE</text></svg>`;
}

export async function saveBlobToDevice(blob: Blob, filename: string, intent: "save"|"share" = "save") {
  if ((intent==="share" || usesMobileFilePicker()) && typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      // Construct synchronously so iOS still sees the Save tap's user activation.
      const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
      const data: ShareData = { files: [file] };
      if (typeof navigator.canShare !== "function" || navigator.canShare(data)) {
        await navigator.share(data);
        return "native-share" as const;
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") {
        throw new Error("wilds_native_save_cancelled");
      }
      // Capability probing and sharing can both reject. Keep downloads usable.
    }
  }
  downloadBlob(blob, filename);
  return "download" as const;
}

export type WildzDownloadedProofObjectVerifier = (
  artifactBytes: Uint8Array,
  artifactMimeType: string,
  artifactFilename: string,
  expectedPayloadBytes: Uint8Array
) => Promise<void>;

export async function createReceizProofObjectArtifact(
  payload: Blob,
  filename: string,
  kind: WildzGameImageKind,
  verifyProofObject?: WildzDownloadedProofObjectVerifier,
  options: { allowEnrollment?: boolean } = {}
) {
  const { sealWildzOwnedCardBlob } = await import("../../lib/receiz/local-seal/browser");
  const artifact = await sealWildzOwnedCardBlob(payload, filename, kind, options);
  const { bytes: proofObject, mimeType, filename: artifactFilename } = artifact;
  // sealWildzOwnedCardBlob verifies the exact artifact and original payload
  // before returning. Do not repeat the same cryptographic round trip here.
  if (verifyProofObject) {
    await verifyProofObject(
      proofObject,
      mimeType,
      artifactFilename,
      new Uint8Array(await payload.arrayBuffer())
    );
  }
  return { bytes: proofObject, filename: artifactFilename, mimeType };
}

export async function downloadReceizProofObject(
  payload: Blob,
  filename: string,
  kind: "card" | "vault",
  options: { verifyProofObject?: WildzDownloadedProofObjectVerifier; outputFilename?: string } = {}
) {
  const artifact = await createReceizProofObjectArtifact(
    payload,
    filename,
    kind,
    options.verifyProofObject
  );
  await saveBlobToDevice(
    new Blob([artifact.bytes.slice().buffer], { type: artifact.mimeType }),
    wildzSealedDownloadFilename(options.outputFilename ?? artifact.filename, artifact.mimeType)
  );
  return artifact;
}

async function svgPngBlob(svg: string, width = 750, height = 1050) {
  const source = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  let image: HTMLImageElement | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    image = new Image();
    const rasterImage = image;
    image.decoding = "async";
    const loaded = new Promise<void>((resolve, reject) => {
      rasterImage.onload = () => resolve();
      rasterImage.onerror = () => reject(new Error("wilds_card_svg_load_failed"));
    });
    image.src = source;
    // Chromium can leave decode() pending indefinitely for a large SVG blob
    // after the image has already loaded. Either completed signal is sufficient
    // before drawing the exact same source bytes to the canvas.
    await Promise.race([
      image.decode().catch(() => loaded),
      loaded
    ]);
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("wilds_card_canvas_unavailable");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await encodeWildsCanvasPng(canvas, "wilds_card_png_failed");
  } finally {
    if (image) {
      image.onload = null;
      image.onerror = null;
      // Removing src leaves Chromium tracking this detached image for viewport
      // changes. An explicit empty source releases it after encoding.
      image.src = "";
    }
    if (canvas) { canvas.width = 0; canvas.height = 0; }
    URL.revokeObjectURL(source);
  }
}

async function serverArtifactPng(kind: "card" | "vault", assets: PortableCardAsset[]) {
  const response = await fetch("/api/wildz/artifact-image", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind, assets })
  });
  if (!response.ok || response.headers.get("x-wildz-raster-authority") !== "verified-card-projection") {
    throw new Error("wildz_artifact_image_failed");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.byteLength) throw new Error("wildz_artifact_image_empty");
  return new Blob([bytes.slice().buffer], { type: "image/png" });
}

export async function downloadPortableCard(
  asset: PortableCardAsset,
  options: { verifyProofObject?: WildzDownloadedProofObjectVerifier } = {}
) {
  if (typeof document === "undefined") throw new Error("wilds_card_download_browser_required");
  const prepared = await preparePortableCardArtifact(asset, options);
  downloadPreparedCardArtifact(prepared);
  return { published: true as const };
}

export async function preparePortableCardArtifact(
  asset: PortableCardAsset,
  options: { verifyProofObject?: WildzDownloadedProofObjectVerifier } = {}
): Promise<PreparedCardArtifact> {
  if (typeof document === "undefined") throw new Error("wilds_card_download_browser_required");
  const filename = portableCreatureFilename(asset.manifest.name);
  await requireGloballyAvailablePublicWildsCard(asset);
  const portable = await renderPortableCardPngBlob(asset);
  const artifact = await createReceizProofObjectArtifact(
    portable,
    `${filename}.png`,
    "card",
    options.verifyProofObject
  );
  return {
    ...artifact,
    fingerprint: cardArtifactFingerprint(asset)
  };
}

export function downloadPreparedCardArtifact(artifact: PreparedCardArtifact) {
  downloadBlob(
    new Blob([artifact.bytes.slice().buffer], { type: artifact.mimeType }),
    artifact.filename
  );
}

export async function portableCardPngBlob(asset: PortableCardAsset) {
  if (typeof document === "undefined") throw new Error("wilds_card_png_browser_required");
  await requireGloballyAvailablePublicWildsCard(asset);
  return renderPortableCardPngBlob(asset);
}

export async function portableCardPngBlobForIdentityOwnership(asset: PortableCardAsset) {
  if (typeof document === "undefined") throw new Error("wilds_card_png_browser_required");
  return renderPortableCardPngBlob(asset);
}

export async function portableRoamingCardPngBlob(asset: PortableCardAsset) {
  if (typeof document === "undefined") throw new Error("wilds_card_png_browser_required");
  const rendered = await svgPngBlob(renderWildsCardSvg(asset, { origin: WILDZ_PRODUCT.origin }))
    .catch(() => serverArtifactPng("card", [asset]));
  const bytes = embedRoamingCardInPng(new Uint8Array(await rendered.arrayBuffer()), asset);
  return new Blob([bytes.slice().buffer], { type: "image/png" });
}

async function renderPortableCardPngBlob(asset: PortableCardAsset) {
  const rendered = await svgPngBlob(renderWildsCardSvg(asset, { origin: WILDZ_PRODUCT.origin }))
    .catch(() => serverArtifactPng("card", [asset]));
  return embedPortableCardBlob(new Uint8Array(await rendered.arrayBuffer()),asset);
}

export async function portableVaultPngBlob(assets: PortableCardAsset[], player?: WildsPlayerVaultPayload) {
  if (typeof document === "undefined") throw new Error("wilds_vault_png_browser_required");
  const rendered = await svgPngBlob(renderWildsVaultSvg(assets), 1200, 900)
    .catch(() => serverArtifactPng("vault", assets));
  const portable = embedPortableVaultInPng(new Uint8Array(await rendered.arrayBuffer()), assets, player);
  return new Blob([portable.slice().buffer], { type: "image/png" });
}

export async function downloadPortableVault(
  assets: PortableCardAsset[],
  player?: WildsPlayerVaultPayload,
  options: { verifyProofObject?: WildzDownloadedProofObjectVerifier } = {}
) {
  if (!assets.length) throw new Error("wilds_vault_empty");
  const digest = sha256PortableBasis(canonicalPortableCardJson(assets.map((asset) => asset.id))).slice(7, 19);
  const portable = await portableVaultPngBlob(assets, player);
  await downloadReceizProofObject(
    portable,
    "wilds-vault.png",
    "vault",
    { ...options, outputFilename: `wilds-vault-${digest}.receized.png` }
  );
}
