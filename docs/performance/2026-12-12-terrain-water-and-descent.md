# Explorer appearance, movement and streaming

Local comparison against `244ae799` using synthetic saves. The browser checks run
the game components in an isolated Next production preview on loopback, with
API and external requests blocked. The baseline and candidate use the same
fixture inputs. No production profiles, credentials or network writes are needed.

## Source boundary

The existing Receiz 129.5.0 reader and inventory admission still determine
which cards may be restored. The old migration loop built and discarded a
legacy list even on an admitted session hit. The hit now uses the admitted list
directly. A miss still recovers each missing family in order, including the
existing exclusion for quarantined families. The first original ID per
migrated ID still selects saved progress. No signature, custody, device,
ordered byte, history, media or admission check was removed.

The explorer projection consumes the existing character digest, which already
binds identity, creation Kai pulse and traits. Hair geometry, pigment, brow
color and embroidered marks are derived locally. There is no extra saved
field, wall clock, registry, frame callback or fetch. Remote presence currently
carries a handle, player ID and style without a genesis record. These actors
use a stable identity-based fallback that can differ from the owner's view.

The fusion display resolves the nested OKLCH mixes emitted by the game for
WebGL and SVG. Original palette strings and proof bytes are preserved.
Terrain and water reuse is likewise confined to display. The default water
projection retains its original ordered representation.

## Reproduction and results

After `pnpm test`, run `node scripts/benchmark-terrain-stream.mjs`. The script
alternates implementations over four runs of 21 measured shifts each, after six
warmup shifts. A single horizontal shift reuses 72 of 81 prepared tiles at
unchanged grade. The tests compare complete positions, normals, UVs, colors
and triangle order, including far coordinates and changed foundations.

| CPU work per shift | Baseline median | Candidate median | Baseline p95 | Candidate p95 |
| --- | ---: | ---: | ---: | ---: |
| Ground, no foundation | 3.846 ms | 1.438 ms | 6.348 ms | 2.475 ms |
| Ground, one graded foundation | 8.327 ms | 0.324 ms | 11.378 ms | 1.127 ms |
| Water, no foundation | 0.642 ms | 0.560 ms | 2.389 ms | 1.503 ms |
| Water, one graded foundation | 9.979 ms | 3.236 ms | 11.843 ms | 5.173 ms |

The separate water comparison used the same sampling schedule at tile Z −9,
checked six expanded triangle sequences against the original builder, and
included the new shore colors. These are local Node preparation measurements.
They exclude GPU shading, browser scheduling and input latency. Surface motion
and reflections use the existing water pass with sky and sunlight. There is
no second camera rendering mirrored scene objects.

The 501-card fixture in `scripts/benchmark-roster-reopen.mjs` had three
alternating runs per version and five repeat opens per run. First opens
admitted all 501 cards, repeats required zero new admissions. Median repeat
time went from 135.34 to 130.80 ms. Median peak heartbeat gap went from
31.82 to 34.45 ms. The small timing difference and mixed results do not
establish a general responsiveness improvement. A fresh process running
`scripts/benchmark-pwa-account-reopen.mjs` retained 301 history events
on one card in 112.65 ms with one proof admission.

## Local visual and interaction checks

- A sample of 512 synthetic keys sharing one creation time produced 512
  different hair position and vertex-color buffer pairs, 501 distinct base
  shades and all six cuts. Each matched after serializing and parsing the
  character. This measures sample diversity, without guaranteeing every
  possible pair looks different. The six Chrome examples were also reloaded.
- Compare the side of the moss-wave head under directional lighting. A swept
  cap previously intersected one temple. The face and hair now share skull
  width, with volume added outward. Both sides are checked on 32 heads.
  The rounded crown and continuous upper shirt have geometry tests. The
  stitched symbol fits the garment using 29 surface queries instead of 174.
- Check a real two-card fusion in the fixture. The original WebGL renderer
  warned about unsupported CSS mixes and displayed gray. All four child
  swatches now match the browser canvas result and the SVG gradient stops.
- At X 5193.10, Z −31508.46 the original input stopped against the departing
  ledge. The new movement allows separating from the lip while retaining
  collisions on entry. Check walking into water, jumping outward and a
  short step from X 5195.60, Z −31509.58 down one shelf. Walking off uses
  current steering, jumping retains launch momentum. Speed and input cadence
  are unchanged. The faster foot cycle is a pose change.
- Compare resident selection with an exhaustive 10,000-animal scan for space,
  range, stable ordering and ties. Reopen the 501-card shelter offline and
  compare the retained head and crouch state. Test jumping under the roof.

## Review scope

The Three.js graphics, procedural model, profiling and QA guidance informed
the single-mesh hair, shared texture sampling, count checks and browser
captures. Playwright drove the isolated previews. The reference was the
existing game and the reported cliff and hair views. No external character
asset or service was introduced. Physical iPhone behavior, live multiplayer,
CI and deployment are outside this local evidence.

## Input and rendering

The 390 × 844 Chrome run used four alternating baseline/candidate/candidate/
baseline sessions with 501 cards. Each session received six pointer presses
at the direction pad. Time to the first animation frame observing a world
position change was 15.83 ms median before and 15.82 ms after. Both had
16.67 ms p95 frame intervals and zero intervals over 50 ms. This is effectively
unchanged. The probe excludes hardware input and display scanout. On the
fixed desktop scene at the same coordinates and visible population, draw
calls went from 99 to 98, triangles from 173,999 to 173,729 and textures
remained at 19. Measurements preceded the separate card presentation pass.

## Collectible fronts

The live card and the saved SVG both consume the 640 × 405 portrait. The
display pass retains the original Heartbound renderer and its historical
digest. It draws the standing pose with curved contours for supported v3
builds, preserves the original floating and serpentine silhouettes and keeps
the habitat-free thumbnail geometry. Absolute scale is bounded at the print
edge to keep the feet in view. The relative growth of head, torso and limbs
comes from the existing level projection. The saved frame keeps its QR,
story and proof fields. The live view continues to show runtime ability
power while the portable front reports the catalog powers.

The preview uses the local identity-ownership PNG renderer with three
synthetic market fixtures. The public publish/save gate, settlement, local
proof reader and historical files were left in place. The server's generated
front cache has a new version. Previously downloaded PNGs retain their
original pixels and carried history.

### Foil and color checks

The same foil stock is drawn behind the art in both outputs. The saved
version has a fixed-angle reflected band, engraved pattern and edge glints.
The interactive sheen moves with pointer position and respects reduced motion.
The live portrait and print share history-driven saturation, hue and care
adjustments. The moving sheen, speaking poses and temporary gameplay states
are separate from the static portrait.

With Chrome's default 2D canvas, draw the live SVG at the same coordinates
as the 750 × 1050 saved card. Compare RGB bytes in a 606 × 310 window at
(72, 208), excluding the frame. Across the three fixtures 37 of 563,580
pixels differed, with a maximum absolute channel difference of 16 of 255.
The print-scale regression test also compares a separate Sharp rasterization.
In an earlier pass, forcing software readback on the comparison canvas while exporting on the
default canvas gave a larger mean absolute channel difference around 1 of
255. The artwork is shared. Rasterizer differences remain possible.

In Chrome the three newly exported PNGs reopened with equivalent canonical
card JSON in a fresh Node process. The 66-pixel native QR regions decoded to
the expected URLs with jsQR. Resizing the codes with a larger surrounding
border was unreliable. At eight widths from 225 to 380 pixels the tested live
card had no vertical overflow and at least six pixels between art and rarity.

The CPU-only portrait comparison used 72 fixture cards, one warmup pass
and five measured passes per version. The original renderer was loaded from
the baseline under the same Node environment. Full portrait generation
fell from 0.928 to 0.135 ms median, with p95 going from 1.277 to 0.301 ms.
Habitat-free thumbnails fell from 0.909 to 0.041 ms median. These are fresh
SVG strings before the object cache, excluding layout, rasterization, foil
frame, proof admission, QR generation and file encoding. The saved PNGs
include more fine detail and grew from about 0.89 MB to 1.12 MB in these
three samples.


### Individual traits

The same display projection reads the original eye pigment, body and facial
proportions, appendage variants, markings, posture, gaze, gesture and aura
where available. In the world the encounter identity remains the source for
stage-one wild appearances through capture. The illustrated card still
uses the carried Heartbound presentation, including its pupil compatibility
choice. These are different views of the same creature. Their poses and
shapes can differ. The renderer does not regenerate either identity to force
a match. A fusion carries a parental variant, so its own blended palette and
inherited markings take precedence over that parent's discovery details.

The in-world gestures share the actor's existing frame callback. They fade
with walking speed, yield to active tasks, and use a nod if the required
part is absent. Missing wings never grant flight. A card can depict a raised
paw, a swept wing or a tilted head in a single exposure. Its aura uses the
particle seed, elemental shape, intensity and celebration path. Story details
such as favorite activities remain in the dossier. Custody data and proof
identifiers are not painted as physical features.

The catalog check followed 250 lineages through all 750 forms, covering
556 standard, 124 shimmer, 44 prism and 26 eternal fronts. For each, the
export contained the shared art, each internal paint reference resolved,
and the card still verified with byte-identical canonical JSON after
rendering. A separate check rasterized 72 stress portraits and compared the
152 × 100 central face regions on 24 Mintcubs. All 24 regions differed.
This sample does not guarantee pairwise uniqueness. The trait tests change
one field at a time in a detached display copy and compare rasterized pixels
while holding the seed fixed. They do not edit or reseal source objects.

In an isolated Chrome scene, six idle or curious actors selected from the
stress cards demonstrated all six supported gestures. Over 661 frames in
11 seconds the renderer reported a constant 50 geometries. The probe
measured a nonzero range for the nod, ear flick, tail curl, hop, paw raise
and wing dip. All six rings retained the required 0.52 emissive intensity.
The inherited aura controlled opacity and particle shape. This is a
geometry count check, not an end-to-end latency measurement.
