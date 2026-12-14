# Underwater heading · 14 December 2026

## What changed

The flutter kick banked the whole explorer around its local Y axis. With the
body pitched almost horizontal, Three.js converted part of that bank into
Euler yaw. The next frame used that yaw as the start of its steering blend.
This amplified a small tilt even with a constant travel direction.

The root now keeps the heading and pitch from `writeWildsExplorerOrientation`.
Only steering banks the spine. The hip, knee, boot and blade animations keep
their original timing, as do buoyancy and arm strokes. The change removes a
root rotation per wet frame and adds no timers, allocations or requests.

## Local checks

Playwright ran the development gameplay fixture at
`/test-fixtures/player-gameplay?route=swim` with Ledgerfox. A temporary
read-only probe sampled the explorer's local matrix each animation frame.
Compare the horizontal direction of its transformed hip-to-head axis
with the accepted facing angle, wrapping the difference at ±180°.

| Input | Before (38cc9426) | After |
| --- | ---: | ---: |
| Hover for 2 seconds | −4.02° to +4.02° | 0° |
| Hold forward, settle for 1.2 seconds, sample for 2.2 seconds | −66.64° to +67.67° | 0° |

Both forward samples covered 133 frames. Fin flex still ranged from −0.80
to +0.80. Adding left steering changed the target by 45° and leaned the
spine by up to 2.33°. One second after release the remaining heading error
was below 0.001°. After removing the probe, two 440 × 956 frames during a
trackpad swim showed the boots alternating under a steady backpack.

A separate Three.js replay held heading at zero, depth at −3, step at 0.20
and age at 10 ms for six seconds. Sampling the last four seconds at 30, 60
and 120 Hz gave peak absolute drift of 28.22°, 62.47° and 131.41° before
the change and zero at all three rates afterward. These are simulated
frame rates. The browser run did not measure a physical iPhone.

## Scope and references

- The gameplay systems workflow and physics selection guide point to the
  existing pose writer. Accepted travel, vertical traversal and collision
  stay with the game. The renderer only projects those inputs.
- The scene, mobile input and performance checklists guided the matrix
  comparison, control release and trackpad checks. The Playwright CLI
  exercised the existing fixture. No debug hook ships.
- The Receiz source and proof history laws and installed v129.5.0 contracts
  leave the held source authoritative. No proof, custody, history, asset,
  persistence or synchronization path changes here.
- The swim pose regressions cover hover, cruise, ascent, descent, steering
  and reduced motion. The render contract guards the root and spine split.
