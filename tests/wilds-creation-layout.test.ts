import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeLocalCreation } from '../src/lib/receiz/wilds-local-creation-planner';
import { designSheet, measureDesign } from '../src/features/play/creation/measured-design';
import { compileCreation, verifyCreationPlan } from '../src/features/play/creation/compiler';
import { overlapsCreationSolids } from '../src/features/play/creation/geometry';
import { creationContextFixture } from './support/creation-fixtures';
import { applyCreationPatch } from '../src/features/play/creation/patch';
import { runCreationProposal } from '../src/features/play/creation/proposal-work';
const context = creationContextFixture({
  techniques: ['assembly', 'masonry', 'cultivation'],
  pose: { position: { x: 16, y: 0, z: 16 }, yaw: 0.32 },
});
const input = (message: string) => ({
  actorId: 'owner',
  requestId: 'design',
  context,
  message,
  selected: null,
  workers: [
    {
      assetId: 'card',
      subjectId: 'creature',
      head: 'sha256:' + 'a'.repeat(64),
      proofDigest: 'sha256:' + 'b'.repeat(64),
      techniques: context.techniques,
      ready: true,
      reasons: [],
    },
  ],
});
const signal = new AbortController().signal;
function plan(message: string) {
  const r = proposeLocalCreation(input(message), signal);
  assert.ok('definition' in r);
  const d = r.definition;
  const c = compileCreation(d, context);
  assert.ok(c.status === 'ready', JSON.stringify(c.status === 'blocked' ? c.blockers : []));
  assert.ok(verifyCreationPlan(c.plan));
  const find = (id: string) => {
    const n = d.nodes.find((n) => n.id === id);
    assert.ok(n, id);
    return n;
  };
  return { d, find, chunks: c.plan.chunks, compiled: c.plan };
}
const cabin =
  'Build a realistic stone cabin 6 x 5 x 3 with timber trim, a covered timber porch and two planters flanking the entrance, no storage';
test('a compound cabin keeps clear access between mirrored planters, with supported porch joinery', () => {
  const { find, d, chunks } = plan(cabin);
  assert.equal(find('room').material, 'stone');
  assert.equal(find('room').shape.width, 6);
  assert.equal(find('porch').material, 'timber');
  assert.equal(find('porch-roof').supports.length, 2);
  assert.equal(find('garden').pose.position.x, -find('garden-2').pose.position.x);
  assert.equal(find('garden-2').behaviors[0].id, 'garden');
  assert.ok(!d.nodes.some((n) => n.id === 'storage'));
  // At 1020 triangles the full bed, two planters and porch need two
  // existing upload pages. Each remains inside its hard 2730 vertex limit.
  assert.equal(chunks.length, 2);
  assert.ok(chunks.every((c) => c.positions.length / 3 <= 2730));
  assert.equal(chunks.flatMap((c) => c.nodeIds).length, d.nodes.length);
  assert.equal(chunks.flatMap((c) => c.materials).length, 3);
  const solids = chunks.flatMap((c) => c.solids);
  for (const a of solids)
    for (const b of solids)
      if (a.id < b.id && !(a.id.startsWith('room:') && b.id.startsWith('room:')))
        assert.ok(!overlapsCreationSolids(a, b), a.id + ' overlaps ' + b.id);
});
test('pavilion furniture is seated on the deck with separate dimensions and named supports', () => {
  const { find, d, chunks } = plan(
    'Design a detailed six by five by three metre wooden pavilion with a 2.4 m wide dining table, and two matching benches.'
  );
  assert.equal(find('pavilion').shape.width, 6);
  assert.equal(find('table').shape.width, 2.4);
  assert.equal(find('table-left').parentId, 'pavilion');
  assert.equal(find('table-left').pose.position.y, find('pavilion').shape.height);
  assert.equal(find('bench').pose.position.z, -find('bench-2').pose.position.z);
  assert.equal(find('bench-2').shape.width, 2.4);
  assert.deepEqual(find('bench-2').supports, ['bench-left-2', 'bench-right-2']);
  assert.ok(d.nodes.length < 40);
  assert.equal(chunks[0].materials.length, 1);
  const solids = chunks.flatMap((c) => c.solids);
  for (const a of solids)
    for (const b of solids) if (a.id < b.id) assert.ok(!overlapsCreationSolids(a, b), a.id + ' overlaps ' + b.id);
});
test('independent object phrases, imperial and metric units, relative position and stacking', () => {
  const { find } = plan(
    'Make a 2 x 2 x 0.6 stone plinth, then place a timber cylinder 40 cm wide, 40 cm deep and 1m tall on top of it. Add a bench to the left of the plinth.'
  );
  assert.equal(find('box').material, 'stone');
  assert.equal(find('cylinder').material, 'timber');
  assert.equal(find('cylinder').shape.width, 0.4);
  assert.equal(find('cylinder').parentId, 'box');
  assert.equal(find('cylinder').pose.position.y, 0.6);
  assert.deepEqual(find('cylinder').supports, ['box']);
  assert.ok(find('bench').pose.position.x < -1);
  assert.equal(plan('Make a wooden table 6 feet wide').find('table').shape.width, 1.8288);
  assert.equal(plan('Make a table 36 inches high').find('table-left').shape.height + 0.08, 0.9144);
});
test('compound requests never silently truncate groups or stack unsupported parts', () => {
  for (const text of [
    'Build 90 benches',
    'Make a 1m wide bench with a 5m wide box on top of it',
    'Make a stone sphere with a box on top of it',
    'Build a two-storey home with a covered porch',
    'A 3 x 3 pavilion with a 6m table and two benches',
  ]) {
    assert.throws(() => plan(text), /fit|limit|supported|porch|up to|floor|clear|flat/i, text);
  }
});
test('offline compound plans and additive edits preserve anchors and the original definition', async () => {
  const r = await runCreationProposal(
    input('A timber table with two matching benches'),
    { localOnly: true, cards: [], lots: [], cardAdmissions: {} },
    signal,
    async () => {
      throw Error('unexpected fetch');
    }
  );
  assert.ok(r.status === 'proposed' && 'definition' in r.proposal);
  const original = plan('A timber table').d;
  const edit = proposeLocalCreation({ ...input('Add two matching benches'), selected: original }, signal);
  assert.ok('patch' in edit);
  const next = applyCreationPatch(original, edit.patch);
  assert.deepEqual(next.nodes.slice(0, original.nodes.length), original.nodes);
  assert.deepEqual(next.nodes, r.proposal.definition.nodes);
  assert.equal(next.seed, original.seed);
});

test('indoor furniture rests on the room floor with a clear entrance and bounded headroom', () => {
  const { find, d, chunks } = plan('A timber home 7 x 7 x 3 with two beds, a table in the middle and two matching benches');
  assert.equal(d.nodes.filter((n) => n.id === 'bed' || n.id === 'bed-2').length, 2);
  assert.equal(find('table-left').parentId, 'room');
  assert.equal(find('table-left').pose.position.y, find('room').shape.thickness);
  assert.equal(find('bench-left-2').pose.position.y, find('room').shape.thickness);
  const solids = chunks.flatMap((c) => c.solids);
  for (const a of solids)
    for (const b of solids)
      if (a.id < b.id && !(a.id.startsWith('room:') && b.id.startsWith('room:')))
        assert.ok(!overlapsCreationSolids(a, b), a.id + ' overlaps ' + b.id);
  assert.throws(() => plan('A timber cabin with a 4m wide table inside the cabin'), /fit|overlap/);
});

test('a dining set interprets an explicit chair count as facing rows with independent feet', () => {
  const { find, d, chunks } = plan('Make a long timber dining table with six matching chairs');
  assert.equal(d.nodes.filter((n) => /^chair(?:-\d+)?$/.test(n.id)).length, 6);
  assert.ok(find('chair-back').pose.position.z < find('chair').pose.position.z);
  assert.ok(find('chair-back-2').pose.position.z > find('chair-2').pose.position.z);
  const solids = chunks.flatMap((c) => c.solids);
  for (const a of solids)
    for (const b of solids) if (a.id < b.id) assert.ok(!overlapsCreationSolids(a, b), a.id + ' overlaps ' + b.id);
  assert.throws(() => plan('Make a table 1m wide with six chairs'), /longer table/);
});

test('nested descriptions introduce their own supports before the placed objects', () => {
  const { find, d } = plan('Arrange six matching chairs around a stone dining table under a 6 by 5 timber pergola');
  assert.equal(find('table').material, 'stone');
  assert.equal(find('table-left').parentId, 'pavilion');
  assert.equal(find('chair-6').material, 'stone');
  assert.equal(find('chair-6').parentId, 'pavilion');
  assert.equal(find('pavilion').shape.width, 6);
  assert.ok(find('table').shape.width >= 1.95);
  assert.equal(d.nodes.filter((n) => /^chair(-\d+)?$/.test(n.id)).length, 6);
  const stacked = plan('Set a 0.6 x 0.6 x 1 timber pillar atop a 2 x 2 x 0.4 stone plinth');
  assert.equal(stacked.find('cylinder').parentId, 'box');
  assert.equal(stacked.find('cylinder').pose.position.y, 0.4);
  assert.equal(stacked.find('box').material, 'stone');
  const pair = plan('Put a stone arch between two timber planters');
  assert.equal(pair.find('garden').pose.position.x, -pair.find('garden-2').pose.position.x);
  assert.ok(pair.find('garden').pose.position.x < 0);
});

test('slatted shade, raised post shoes and open chair backs have real clearance and supports', () => {
  const { d, find, chunks } = plan(
    'Build a realistic 6 x 5 x 3 wooden pergola with nine rafters and stone footings.\n' +
      'A 2.4 m wide timber dining table\nThree matching chairs on each side'
  );
  assert.equal(find('pavilion').material, 'timber');
  assert.equal(find('pavilion-front-left-base').material, 'stone');
  assert.deepEqual(find('pavilion-front-left').supports, ['pavilion-front-left-base']);
  assert.equal(d.nodes.filter((n) => n.id.startsWith('pavilion-rafter-')).length, 9);
  assert.ok(!d.nodes.some((n) => n.id === 'pavilion-roof'));
  assert.deepEqual(find('pavilion-rafter-5').supports, ['pavilion-front-beam', 'pavilion-rear-beam']);
  assert.equal(find('pavilion-rafter-5').pose.position.x, 0);
  assert.equal(find('chair-back-6').supports.length, 3);
  assert.equal(find('chair-6').pose.position.z, -find('chair-5').pose.position.z);
  assert.ok(chunks.every((c) => c.positions.length / 3 <= 2730));
  const solids = chunks.flatMap((c) => c.solids);
  for (const a of solids)
    for (const b of solids) if (a.id < b.id) assert.ok(!overlapsCreationSolids(a, b), a.id + ' overlaps ' + b.id);
});

test('dining shorthand respects explicit counts, sizing, exclusions and limits', () => {
  const { find } = plan('A timber dining table for six');
  assert.equal(find('chair-6').material, 'timber');
  assert.equal(plan('A dining table flanked by two matching benches').find('bench-2').shape.width, 1.2);
  assert.equal(plan('A long table surrounded by four chairs').find('chair-4').pose.yaw, 0);
  assert.throws(() => plan('A table for six with two chairs'), /count/);
  assert.throws(() => plan('A table for six without chairs'), /exclusion/);
  assert.throws(() => plan('A table with seven chairs on each side'), /12 copies/);
  assert.throws(() => plan('A pergola with 90 rafters'), /rafters/);
  assert.throws(() => plan('A table between three benches'), /two/);
});

test('the proposal worker keeps a multiline build usable offline and after a cold reopen', async () => {
  const message = 'A 6 by 5 timber pergola with twenty-one rafters\nA 2.8 metre long table\nFour matching chairs on each side';
  const result = await runCreationProposal(
    input(message),
    { localOnly: true, cards: [], lots: [], cardAdmissions: {} },
    signal,
    async () => {
      throw Error('unexpected fetch');
    }
  );
  assert.ok(result.status === 'proposed' && 'definition' in result.proposal);
  const reopened = JSON.parse(JSON.stringify(result.proposal.definition));
  const preview = compileCreation(reopened, context);
  assert.ok(preview.status === 'ready' && verifyCreationPlan(preview.plan));
  const { find, d } = plan(message);
  assert.equal(d.digest, reopened.digest);
  assert.equal(find('table').shape.width, 2.8);
  assert.equal(find('table').shape.depth, 0.8);
  assert.equal(find('chair-8').parentId, 'pavilion');
  assert.equal(d.nodes.filter((n) => n.id.startsWith('pavilion-rafter-')).length, 21);
  assert.throws(() => plan('A timber pergola with twenty-five rafters'), /rafters/);
});

test('spoken sizes and an unevenly spelled cabin keep furnishings in the requested corners', () => {
  const {find} = plan('buidl a rustci tmiber cabbin five and a half meters wide and 4½ meters deep with a usable bed in the bakc rigth corner and a chset in the rear lft, no garden');
  assert.equal(find('room').shape.width, 5.5);
  assert.equal(find('room').shape.depth, 4.5);
  const frame=find('bed-frame');
  assert.ok(frame.pose.position.x>0);
  for (const key of ['bed','pillow','headboard']) assert.equal(find(key).pose.position.x,frame.pose.position.x);
  assert.ok(find('storage').pose.position.x<0);
  const inferred=plan('timber cabin with storage on the left');
  assert.ok(inferred.find('bed').pose.position.x>0);
  assert.throws(()=>plan('cabin with bed on the left and storage on the left'),/separate rear corners/);
});

test('design lab conformance: a trailing unit sizes every axis of a dimension triple', () => {
  const explicit = plan('A stone cabin 10 feet by 12 feet by 8 feet');
  for (const message of [
    'A stone cabin 10 x 12 x 8 feet',
    'A stone cabin 10 × 12 × 8 ft',
    'A stone cabin 10 by 12 by 8 feet',
    'A stone cabin 10x12x8feet',
    'A stone cabin 304.8 cm x 12 x 8 feet',
    'A stone cabin 3048x3657.6x2438.4mm',
  ]) {
    const { d, compiled } = plan(message);
    const request = { definition: d, plan: compiled, message, requestId: 'design' };
    assert.deepEqual(measureDesign(request).supplied, { width: 3.048, depth: 3.6576, height: 2.4384 }, message);
    assert.deepEqual(d.nodes, explicit.d.nodes, message);
    assert.match(designSheet(request), /3048 × 3657\.6 × 2438\.4 mm/, message);
  }
});

test('compound lengths do not become separate objects, counts or competing dimensions', () => {
  const feet=plan("build a table 6' 6\" wide");
  assert.equal(feet.find('table').shape.width,1.9812);
  assert.equal(plan('a table six feet and six inches wide').find('table').shape.width,1.9812);
  assert.equal(plan('a table 2 1/4 metres wide').find('table').shape.width,2.25);
  assert.equal(plan('a table two and three quarters metres wide').find('table').shape.width,2.75);
});


test('measured sheet reports actual floor, headroom and planner choices independent of site rotation',()=>{
 const message='build a timber cabin five and a half meters wide with a 1.1m wide doorway and 2.1m of clear headroom and a bed on the right';
 const {d,find}=plan(message);
 const compiled=compileCreation(d,context);
 assert.ok(compiled.status==='ready');
 const request={definition:d,plan:compiled.plan,message,requestId:'design'};
 const m=measureDesign(request);
 const frame=m.parts.find(part=>part.node.id==='bed-frame')!;
 assert.ok(Math.abs(frame.x-find('bed-frame').pose.position.x)<1e-8);
 assert.ok(Math.abs(m.bounds.right-m.bounds.left-5.5)<1e-8);
 assert.equal(m.supplied?.width,5.5);
 assert.equal(m.supplied?.height,undefined);
 assert.equal(measureDesign({...request,requestId:'another'}).supplied,undefined);
 const lintel=m.parts.find(p=>p.label==='room:lintel')!;
 const floor=m.parts.find(p=>p.label==='room:floor')!;
 assert.ok(Math.abs(lintel.y-lintel.h-floor.y-floor.h-2.1)<1e-8);
 const doc=designSheet(request);
 assert.match(doc,/1100 × 2100 clear above floor/);
 assert.match(doc,/Matches request/);
 assert.match(doc,/Planner choice/);
 assert.match(doc,/Concept for review only/);
 assert.ok(!doc.includes(message));
 assert.ok(!doc.includes(d.creatorId+':'));
 assert.ok(verifyCreationPlan(compiled.plan));
 compiled.plan.chunks[0].positions[0]+=1;
 assert.throws(()=>designSheet(request),/plan_changed/);
});
