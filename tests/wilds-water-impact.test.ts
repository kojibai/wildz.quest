import assert from "node:assert/strict";
import test from "node:test";
import { createWildsWaterImpact } from "../src/features/play/wilds-water-impact";

test("water entry reuses its geometry, forms a translucent crest and clears after the last drop", () => {
  const { geometry, update } = createWildsWaterImpact();
  const positions = geometry.getAttribute("position");
  const colors = geometry.getAttribute("color");
  const index = geometry.getIndex()!;
  const crest = () => {
    let height = 0;
    const {start, count} = geometry.drawRange;
    assert.ok(start + count <= index.count);
    for (let i = start; i < start + count; ++i) {
      const vertex = index.getX(i);
      assert.ok(vertex < positions.count);
      height = Math.max(height, positions.getY(vertex));
      assert.ok(colors.getW(vertex) >= 0 && colors.getW(vertex) <= 1);
    }
    return height;
  };
  assert.equal(update(80, 0, true, .75), true);
  const step = crest();
  assert.ok(step > 0 && step < .28);
  assert.equal(update(180, 1, false, .75), true);
  assert.ok(crest() > step * 4);
  assert.ok(colors.getW(1) > 0 && colors.getW(1) < 1);
  const count = geometry.drawRange.count;
  update(180, 1, false, .35);
  assert.ok(geometry.drawRange.count < count);
  assert.equal(update(1100, 1, false, 1), false);
  assert.equal(geometry.drawRange.count, 0);
  assert.equal(geometry.getAttribute("position"), positions);
  assert.equal(geometry.getAttribute("color"), colors);
  assert.equal(geometry.getIndex(), index);
  geometry.dispose();
});
