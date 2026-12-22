import assert from "node:assert/strict";
import { test } from "node:test";
import { DataTexture } from "three";
import { createAtlasReliefBinding } from "../src/features/play/wilds-atlas-relief.js";

function surface(mask: number) {
  return { ridgeGrid: { value: new DataTexture() }, ridgeMask: { value: mask } };
}

for (const mode of ["numeric", "addressed", "overviewNumeric", "overviewAddressed"] as const) {
  test(`a compiled ${mode} atlas tile follows rebases and late mountain updates`, () => {
    const first = surface(1);
    const binding = createAtlasReliefBinding(first);
    binding.update(first, 48, -96);
    const compile = binding[mode];
    const shader: Parameters<typeof compile>[0] = {
      vertexShader: "#include <begin_vertex>",
      fragmentShader: "#include <color_fragment>",
      uniforms: {}
    };
    compile(shader);
    const uniforms = shader.uniforms;
    assert.equal(uniforms.ridgeGrid.value, first.ridgeGrid.value);
    assert.deepEqual(uniforms.ridgeAnchor.value, [48, -96]);
    const next = surface(7);
    binding.update(next, -192, 336, 3, 0.75);
    assert.equal(binding[mode], compile);
    assert.deepEqual(uniforms.ridgeAnchor.value, [-192, 336]);
    if (mode.startsWith("overview")) assert.deepEqual(uniforms.atlasGrid.value, [3, 0.75]);
    if (mode === "numeric" || mode === "overviewNumeric") assert.equal(uniforms.atlasAnchor.value, uniforms.ridgeAnchor.value);
    else assert.equal(uniforms.atlasAnchor, undefined);
    assert.equal(uniforms.ridgeGrid.value, next.ridgeGrid.value);
    assert.equal(uniforms.ridgeMask.value, 7);
    next.ridgeGrid.value = new DataTexture();
    next.ridgeMask.value = 15;
    assert.equal(uniforms.ridgeGrid.value, next.ridgeGrid.value);
    assert.equal(uniforms.ridgeMask.value, 15);
  });
}
