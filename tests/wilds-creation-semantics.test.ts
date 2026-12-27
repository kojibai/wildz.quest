import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proposeLocalCreation } from '../src/lib/receiz/wilds-local-creation-planner';
import { compileCreation, verifyCreationPlan } from '../src/features/play/creation/compiler';
import { parseCreationDefinition } from '../src/features/play/creation/definition';
import { runCreationProposal } from '../src/features/play/creation/proposal-work';
import { creationContextFixture } from './support/creation-fixtures';

const context = creationContextFixture({
  techniques: ['assembly', 'masonry', 'cultivation'],
  budget: { timber: 10000, hay: 100, stone: 10000 },
  pose: { position: { x: 16, y: 0, z: 16 }, yaw: 0.43 },
});
const signal = new AbortController().signal;
const request = (message: string) => ({
  actorId: 'owner',
  requestId: 'semantics',
  selected: null,
  workers: [
    {
      assetId: 'card',
      subjectId: 'creature',
      head: 'sha256:' + 'a'.repeat(64),
      proofDigest: 'sha256:' + 'b'.repeat(64),
      techniques: ['assembly'],
      ready: true,
      reasons: [],
    },
  ],
  message,
  context,
});
function design(message: string) {
  const result = proposeLocalCreation(request(message), signal);
  assert.ok('definition' in result);
  return result.definition;
}

test('exclusions cover synonyms, lists and conjunctions without suppressing later positive clauses', () => {
  const plain = design('Build a timber cabin 6 x 4 x 3');
  for (const text of [
    'without storage',
    'no chest or planter',
    'do not add a storage chest',
    'without a garden bed',
    'skip the crates',
    'without storage, a planter or a chest',
  ]) {
    assert.deepEqual(design('Build a wooden house 6 m wide, 4 m deep and 3 m tall ' + text), plain, text);
  }
  const mixed = design('Build a cottage with no storage but with a garden, without a bed');
  assert.ok(mixed.nodes.some((n) => n.id === 'garden'));
  assert.ok(!mixed.nodes.some((n) => /bed|storage|pillow/.test(n.id)));
  assert.ok(design('Build a house with a garden bed and no chest').nodes.some((n) => n.id === 'bed'));
  assert.ok(
    design('Build a 4 room house on two floors, no bed or garden but include storage').nodes.some((n) => n.id === 'storage')
  );
  assert.ok(
    !design('Build a 4 room house on two floors, no bed or garden but include storage').nodes.some((n) => n.id === 'bed')
  );
  assert.throws(() => design('Do not build a chest'), /intent|exclud|specify/i);
  assert.throws(() => design('Build a house without storage but add a chest'), /conflict|both/i);
});

test('material and dimension scope follow each noun including defaults and local exclusions', () => {
  const d = design('Build a stone cabin 6×4×3 with a wooden storage chest 1.4 m wide and a 2 x 3 garden and a hay bed');
  const part = (id: string) => d.nodes.find((n) => n.id === id)!;
  assert.deepEqual(
    ['room', 'storage', 'bed'].map((id) => part(id).material),
    ['stone', 'timber', 'hay']
  );
  assert.deepEqual(
    ['room', 'storage', 'garden'].map((id) => [part(id).shape.width, part(id).shape.depth]),
    [
      [6, 4],
      [1.4, 0.7],
      [2, 3],
    ]
  );
  const home = design('Build a house with a stone chest and garden');
  assert.equal(home.nodes[0].material, 'timber');
  assert.equal(home.nodes.find((n) => n.id === 'storage')!.material, 'stone');
  assert.ok(design('Make a cabin without wood or straw').nodes.every((n) => n.material === 'stone'));
  assert.throws(() => design('Build a stone house, no stone'), /conflict|both/i);
  assert.throws(() => design('Make a house with a 7 m wide chest'), /fit|clear/i);
});

test('detail requests produce supported, costed, batched geometry within the same low-tier render page', () => {
  for (const item of ['timber cabin 6 x 4 x 3', 'wooden table', 'timber bench', 'stone chest', 'wooden garden', 'timber bed']) {
    const plain = design('Build a ' + item),
      detail = design('Build a photorealistic ' + item);
    assert.notDeepEqual(plain.nodes, detail.nodes, item);
    assert.deepEqual(design('Build a highly detailed ' + item), detail);
    assert.deepEqual(design('Build a ' + item + ' without extra detail'), plain);
    const a = compileCreation(plain, context),
      b = compileCreation(detail, context);
    assert.ok(a.status === 'ready' && b.status === 'ready');
    assert.ok(verifyCreationPlan(b.plan));
    assert.equal(b.plan.chunks.length, a.plan.chunks.length);
    assert.equal(b.plan.chunks[0].materials.length, a.plan.chunks[0].materials.length);
    assert.ok(b.plan.chunks[0].positions.length / 3 <= 2730);
    assert.deepEqual(parseCreationDefinition(JSON.parse(JSON.stringify(detail))), detail);
    assert.throws(() => parseCreationDefinition({ ...detail, nodes: plain.nodes }));
  }
  const home = design('A realistic timber cabin 6 x 4 x 3 without a bed');
  const door = home.nodes[0].shape.doorway!;
  for (const n of home.nodes.slice(1)) {
    assert.ok(n.parentId === 'room' && n.supports.length);
    assert.ok(n.pose.position.y >= door.height || Math.abs(n.pose.position.x) - n.shape.width / 2 >= door.width / 2 - 1e-8);
  }
  assert.match(home.nodes.map((n) => n.id).join(' '), /lintel/);
  assert.equal(compileCreation(home, { ...context, budget: { timber: 1 } }).status, 'blocked');
});

test('refinements never turn a negative request into a deletion or silently add a forbidden item', () => {
  const selected = design('Build a timber home with a chest');
  for (const message of ['Do not add a bed', 'Remove storage', 'Make it without a chest']) {
    assert.throws(() => proposeLocalCreation({ ...request(message), selected }, signal));
  }
  const a = proposeLocalCreation({ ...request('Add a garden without storage'), selected }, signal);
  assert.ok('patch' in a && a.patch.baseDigest === selected.digest);
  assert.ok(a.patch.operations.every((op) => op.op === 'add' && op.node.id.startsWith('garden')));
});

test('offline worker returns a truthful empty home and keeps explicit graph inputs exact', async () => {
  const r = await runCreationProposal(
    request('Build a detailed home without a bed or storage'),
    { cards: [], lots: [], cardAdmissions: {}, allowLocalOnUnavailable: true },
    signal,
    async () => {
      throw Error('offline');
    }
  );
  assert.ok(r.status === 'proposed' && 'definition' in r.proposal);
  assert.doesNotMatch(r.proposal.reply, /has a separate bed|its separate bed/);
  assert.ok(!r.proposal.definition.nodes.some((n) => n.id === 'bed' || n.id === 'storage'));
  const graph = design('Build a timber box');
  assert.deepEqual(design(JSON.stringify(graph)), graph);
});

test('realism edits attach to an existing shell and remain flush after a resize', async () => {
  const { applyCreationPatch } = await import('../src/features/play/creation/patch');
  const original = design('Build a stone house');
  const update = (selected: typeof original, message: string) => {
    const p = proposeLocalCreation({ ...request(message), selected }, signal);
    assert.ok('patch' in p);
    return applyCreationPatch(selected, p.patch);
  };
  const evolved = update(original, 'Make it more realistic with timber trim');
  assert.deepEqual(evolved.nodes.slice(0, original.nodes.length), original.nodes);
  assert.equal(evolved.seed, original.seed);
  assert.equal(evolved.creatorId, original.creatorId);
  assert.equal(evolved.nodes.find((n) => n.id === 'lintel')?.material, 'timber');
  const deeper = update(evolved, 'Make it 6 metres deep');
  assert.equal(deeper.nodes.length, evolved.nodes.length);
  for (const n of deeper.nodes.slice(original.nodes.length))
    assert.ok(Math.abs(n.pose.position.z + n.shape.depth / 2 + 3) < 1e-8);
  assert.throws(() => update(deeper, 'Make it realistic'), /already/);
});

test('separate frame, mattress and storage requirements stay within an explicitly sized room', () => {
  const home = design(
    'Make a realistic 5 x 6 x 3 stone cabin with timber posts, a 1.6 m wide hay bed and a 1 m wide wooden chest'
  );
  const room = home.nodes[0],
    eave = home.nodes.find((n) => n.id === 'eave')!;
  assert.equal(room.material, 'stone');
  assert.equal(room.shape.width, 5);
  assert.equal(eave.material, 'timber');
  assert.equal(home.nodes.find((n) => n.id === 'bed-frame')?.shape.width, 1.6);
  assert.equal(home.nodes.find((n) => n.id === 'bed')?.material, 'hay');
  assert.equal(home.nodes.find((n) => n.id === 'storage')?.shape.width, 1);
  assert.throws(() => design('Build a cabin without a roof'), /roof/);
  assert.throws(() => design('Build a cabin with a bed 8m long'), /fit/);
});

test('only the original frozen snapshot is reusable, including after a cold JSON reopen', () => {
  const original = design('A detailed cottage with storage');
  const cold = JSON.parse(JSON.stringify(original));
  const reopened = parseCreationDefinition(cold);
  assert.deepEqual(reopened, original);
  assert.notEqual(reopened, cold);
  assert.ok(Object.isFrozen(reopened.nodes[0].shape));
  cold.nodes[0].shape.width++;
  assert.throws(() => parseCreationDefinition(cold));
  const plan = compileCreation(reopened, context);
  assert.equal(plan.status, 'ready');
  if (plan.status === 'ready') {
    assert.ok(verifyCreationPlan(plan.plan));
    plan.plan.chunks[0].positions[0] += 1;
    assert.ok(!verifyCreationPlan(plan.plan));
  }
});

test('room, doorway and bed interpret size separately and explicit sizes win over adjectives', () => {
  const d = design('Make a spacious timber house 6m wide with a 1.5 x 2.2 doorway and a double bed');
  assert.deepEqual(d.nodes[0].shape.doorway, { width: 1.5, height: 2.2 });
  assert.equal(d.nodes[0].shape.width, 6);
  assert.equal(d.nodes[0].shape.depth, 6);
  assert.equal(d.nodes.find((n) => n.id === 'bed-frame')?.shape.width, 1.6);
  assert.equal(design('Build a shelter with a broad entrance').nodes[0].shape.doorway?.width, 1.6);
  assert.throws(() => design('A shelter with a 0.3m wide doorway'), /clear width/);
});

test('selected doorway dimensions resize its frame only, and a later chest sits on the floor', async () => {
  const { applyCreationPatch } = await import('../src/features/play/creation/patch');
  const home = design('A realistic timber cabin 5 x 4 x 3');
  const edit = proposeLocalCreation({ ...request('Make the entrance 1.6m wide and 2.3m tall'), selected: home }, signal);
  assert.ok('patch' in edit);
  const next = applyCreationPatch(home, edit.patch);
  assert.deepEqual(next.nodes[0].shape, { ...home.nodes[0].shape, doorway: { width: 1.6, height: 2.3 } });
  assert.equal(next.nodes.find((n) => n.id === 'lintel')?.pose.position.y, 2.3);
  const add = proposeLocalCreation({ ...request('Add a small chest without a garden'), selected: next }, signal);
  assert.ok('patch' in add);
  const chest = applyCreationPatch(next, add.patch).nodes.find((n) => n.id === 'storage')!;
  assert.equal(chest.parentId, 'room');
  assert.equal(chest.pose.position.y, next.nodes[0].shape.thickness);
  assert.ok(chest.pose.position.x > 0 && chest.pose.position.z > 0);
});

test('rough speech preserves material, dimensions, detail, supported functions and exclusions', () => {
  for (const [rough, clean] of [
    ['buidl a realisitc tmiber cbain six by four by three w/ a bed w/o stroage',
      'build a realistic timber cabin 6 x 4 x 3 with a bed without storage'],
    ['uh a stnoe cotage w/ timbber trim and a bed i dont want a chset',
      'a stone cottage with timber trim and a bed without a chest'],
    ['pavillion w/ slattted roof', 'pavilion with slatted roof'],
    ['a taable and two chiarS beside the table', 'a table and two chairs beside the table'],
  ]) {
    const definition = design(rough);
    assert.deepEqual(definition.nodes, design(clean).nodes);
    const result = compileCreation(definition, context);
    assert.equal(result.status, 'ready', JSON.stringify(result.status === 'blocked' && result.blockers));
  }
  assert.throws(() => design('a cabn w/ a bed witout a bed'), /both requests and excludes/);
  assert.throws(() => design('a galss huse'), /registered creation materials/);
  assert.throws(() => design('a hose'), /supported local intent/);
});
