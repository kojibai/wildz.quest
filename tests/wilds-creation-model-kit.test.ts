import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compileCreation } from '../src/features/play/creation/compiler';
import { CREATION_KIT_MODELS, CREATION_KIT_ROOT, creationKitFit } from '../src/features/play/creation/creation-kit';
import { proposeLocalCreation } from '../src/lib/receiz/wilds-local-creation-planner';
import { creationContextFixture } from './support/creation-fixtures';

const folder = `public${CREATION_KIT_ROOT}`;

test('the creation kit is bounded, hash-pinned, static and self-contained', () => {
  const manifest = JSON.parse(readFileSync(`${folder}manifest.json`, 'utf8')) as { license: string; models: { file: string; bytes: number; sha256: string; triangles: number; materials: number }[] };
  assert.equal(manifest.license, 'CC0-1.0');
  assert.deepEqual(manifest.models.map(row => row.file), CREATION_KIT_MODELS.map(model => `${model}.glb`));
  assert.ok(manifest.models.reduce((n, row) => n + row.bytes, 0) < 280 * 1024);
  for (const row of manifest.models) {
    const glb = readFileSync(folder + row.file);
    assert.equal(glb.toString('ascii', 0, 4), 'glTF');
    assert.equal(glb.length, row.bytes);
    assert.equal(createHash('sha256').update(glb).digest('hex'), row.sha256);
    const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.equal(doc.nodes.length, 1);
    assert.equal(doc.meshes.length, 1);
    assert.ok(!doc.animations && !doc.skins && !doc.extensionsRequired);
    assert.ok(doc.buffers.every((entry: { uri?: string }) => !entry.uri));
    assert.ok(doc.images.every((image: { uri?: string; mimeType: string }) => !image.uri && image.mimeType === 'image/jpeg'));
    const draws = doc.meshes[0].primitives as { indices: number }[];
    assert.equal(draws.length, row.materials);
    assert.ok(draws.length <= 2);
    assert.equal(draws.reduce((n, primitive) => n + doc.accessors[primitive.indices].count / 3, 0), row.triangles);
    assert.ok(row.triangles <= 800);
  }
});

test('chat designs use existing compiled shapes, with exact pose and physical size before and after model selection', () => {
  const context = creationContextFixture({ pose: { position: { x: 4, y: 1, z: 2 }, yaw: Math.PI / 2 }, budget: { timber: 40, stone: 40 }, techniques: ['assembly', 'masonry'] });
  for (const [message, model, size] of [
    ['Build a stone wall 3 m wide and 2 m tall', 'stone-wall', [3, 2, .3]],
    ['Build a timber deck 4 m wide and 2 m deep', 'timber-deck', [4, .24, 2]],
    ['Build a timber table 2 m wide and .9 m tall', 'timber-table', [2, .9, .8]],
  ] as const) {
    const proposal = proposeLocalCreation({ requestId: model, actorId: 'owner', message, selected: null, workers: [], context }, new AbortController().signal);
    if (!('definition' in proposal)) throw Error('Expected definition');
    assert.deepEqual(proposal.definition.assets, []);
    const compiled = compileCreation(proposal.definition, context);
    if (compiled.status !== 'ready') throw Error(JSON.stringify(compiled.blockers));
    assert.equal(compiled.plan.chunks.length, 1);
    const [chunk] = compiled.plan.chunks;
    const shape = creationKitFit(proposal.definition, chunk);
    assert.equal(shape?.model, model);
    assert.equal(shape.yaw, context.pose.yaw);
    assert.deepEqual(shape.position.map(n => +n.toFixed(5)), [4, 1, 2]);
    assert.deepEqual(shape.size.map(n => +n.toFixed(5)), size);
    assert.equal(creationKitFit(undefined, chunk), undefined);
    const exact = compileCreation(proposal.definition, context);
    if (exact.status !== 'ready') throw Error('Expected repeatable compile');
    assert.equal(compiled.plan.digest, exact.plan.digest);
  }
});
