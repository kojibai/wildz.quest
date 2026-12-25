import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { WildsCard } from "../src/features/play/WildsCard";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { wildsCardArtwork } from "../src/features/play/wilds-card-artwork";
import { profileCardWindow } from "../src/features/profile/use-profile-card-window";

test("a long owner profile keeps the same scroll extent and every visible pair on both passes", () => {
  for (const count of [25, 101, 256, 10001]) {
    for (const [pitch, height] of [[323.375, 641], [282.25, 921], [501, 680]]) {
      const extent = Math.ceil(count / 2) * pitch;
      for (let row = -3; row <= Math.ceil(count / 2); row++) {
        const offset = row * pitch + pitch * .75;
        const range = profileCardWindow(count, offset, height, pitch);
        assert.equal(range.first % 2, 0);
        assert.ok(range.first >= 0 && range.end <= count);
        assert.ok(range.end - range.first <= 28);
        assert.ok(range.first <= Math.max(0, row) * 2);
        assert.ok(range.end >= Math.min(count, Math.ceil((offset + height) / pitch) * 2));
        assert.equal(range.before + Math.ceil((range.end - range.first) / 2) * pitch + range.after, extent);
      }
      assert.equal(profileCardWindow(count, extent, height, pitch).end, count);
      assert.equal(profileCardWindow(count, 0, height, pitch).first, 0);
    }
  }
});

test("a still profile preview decodes the exact creature and foil separately while the full card stays interactive", () => {
  const asset = sealCollectedCard({ capturedAt: "2026-08-11T12:00:00.000Z", encounterId: "profile-window", formId: "mintcub-1", ownerReceizId: "receiz:profile-owner" });
  const preview = renderToStaticMarkup(<WildsCard asset={asset} compact interactive={false} />);
  const layers = Array.from(preview.matchAll(/src="data:image\/svg\+xml,([^"]+)"/g), match => decodeURIComponent(match[1]!.replaceAll("&#x27;", "'")));
  assert.equal(layers.length, 2);
  assert.match(layers[0]!, /data-card-metal=/);
  assert.equal(layers[1], wildsCardArtwork(asset));
  assert.doesNotMatch(preview, /<defs>|wilds-card-front-story/);
  const full = renderToStaticMarkup(<WildsCard asset={asset} />);
  assert.ok(full.includes(layers[1]!));
  assert.ok(full.includes(layers[0]!));
  assert.match(full, /wilds-card-front-story/);
});
