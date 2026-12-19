import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { frameShape } from "../src/features/play/wilds-addressed-terrain";
import { sampleWildsTerrain } from "../src/features/play/wilds-terrain-authority";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { getWildsGroundTexture, hydrateWildsGroundTexture } from "../src/features/play/wilds-ground-texture";

test("streaming terrain shares one ground sampler and keeps its native decoded detail", async () => {
  const originalFetch = globalThis.fetch;
  const originalBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;
  let requests = 0;
  let decodes = 0;
  let closed = 0;
  let resolveFetch!: (response: Response) => void;
  globalThis.fetch = (() => { requests++; return new Promise<Response>(resolve => { resolveFetch = resolve; }); }) as typeof fetch;
  globalThis.createImageBitmap = (async () => { decodes++; return { width: 512, height: 512, close: () => { closed++; } }; }) as unknown as typeof createImageBitmap;
  globalThis.document = { createElement: () => ({ getContext: () => ({
    drawImage() {}, getImageData: () => ({ data: new Uint8Array(512 * 512 * 4).fill(120) })
  }) }) } as unknown as Document;
  try {
    const ground = getWildsGroundTexture();
    assert.equal(ground.image.width, 128, "ready immediately with local grain");
    const pending = hydrateWildsGroundTexture();
    assert.equal(hydrateWildsGroundTexture(), pending);
    assert.equal(getWildsGroundTexture(), ground);
    assert.equal(requests, 1, "a fixed delay must not postpone settled ground detail");
    resolveFetch({ ok: true, blob: async () => new Blob(["texture"]) } as Response);
    await pending;
    assert.equal(decodes, 1);
    assert.equal(closed, 1);
    assert.equal(getWildsGroundTexture(), ground);
    assert.equal(ground.image.width, 512);
    assert.equal(ground.image.data?.[0], 120);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.createImageBitmap = originalBitmap;
    globalThis.document = originalDocument;
  }
});

test("closed optional experiences do not start their imports during world boot", () => {
  const source = readFileSync("src/features/play/PlayCampaign.tsx", "utf8");
  for (const component of ["WildsLandmarkExperience", "WildsSettlementExperience", "WildsEcologyExperience", "WildsRaidExperience"]) {
    assert.match(source, new RegExp(`<WildsVisitedSurface active=\\{[^\\n]+\\}>\\s*<${component}`));
  }
});


test("startup terrain optimization preserves every sampled terrain field", () => {
  const samples = [];
  for (let z = -30; z <= 30; z++) for (let x = -30; x <= 30; x++) {
    samples.push(sampleWildsTerrain(x * 2.125, z * 2.125));
  }
  // Recorded from the original implementation, including normals, traversal,
  // materials, regions and water depth, across 3,721 land/water/route positions.
  assert.equal(createHash("sha256").update(JSON.stringify(samples)).digest("hex"),
    "66d4659cccfbf1c1c139b001b4db8728d553b39503dececc5f6cbaf488a3ea01");
});

test("authored mask acceleration preserves terrain across distant world coordinates", () => {
  const hash = createHash("sha256");
  for (let z = -100; z <= 100; z++) for (let x = -100; x <= 100; x++) {
    hash.update(JSON.stringify(sampleWildsTerrain(x * 7.123, z * 7.789)));
  }
  // Recorded before caching authored mask heights and rejecting distant masks.
  assert.equal(hash.digest("hex"),
    "a57c797de3b8bdb3473c3993e50a4528954c0b0cf325619aad7430844bc722ae");
});

test("opening ridge heights match full terrain at home and beyond numeric world coordinates", () => {
  const distant = { worldVersion: 11, regionX: "198765432101234567890", regionZ: "-123456789009876543210", localX: 0, localZ: 0 } as const;
  for (const origin of [undefined, distant]) {
    const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0, origin);
    assert.ok(physical.mountainFields.length > 0);
    for (const ridge of physical.mountainFields) {
      for (const node of ridge.nodes) {
        const { x, z } = node;
        assert.equal(node.baseY, frameShape(x, z, origin).elevation);
      }
    }
  }
});

test("the initial world canvas measures immediately and optional audio follows the world draw", () => {
  const canvas = readFileSync("src/features/play/WildsWorldCanvas.tsx", "utf8");
  // react-use-measure connects ResizeObserver to its scroll debounce too.
  assert.match(canvas, /<Canvas\s[\s\S]*?resize=\{\{ debounce: 0, scroll: false \}\}/);
  const campaign = readFileSync("src/features/play/PlayCampaign.tsx", "utf8");
  const presentation = readFileSync("src/features/play/use-wilds-presentation.ts", "utf8");
  assert.match(campaign, /prepareAudio: worldDrawn && worldVisible/);
  assert.match(presentation, /const canPrepare = [^;]*audioInputScope\.current\.prepareAudio/);
});
