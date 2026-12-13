# Companion attention and world lighting

Local qualification against `724800f9` on December 12, 2026. No changes to saved state, creature proofs, movement speed, progression or settlement.

## Reproduce

Run `pnpm test` and then `node scripts/benchmark-trail-attention.mjs`. The final two rows compare the previous HUD and lighting calculations with the revised queries on the same 200 positions among 10,000 synthetic events. Each traversal uses a fresh dictionary, including initial indexing and crossing cell boundaries. The benchmark checks the exact source ID, distance and darkness at every position. It reports the median average cost per step over five measured traversals after a warmup.

| HUD and storm lighting | Full scan | Revised |
| --- | ---: | ---: |
| Local run after the build | 1.2596 ms | 0.0211 ms |

This measures CPU time for these queries only. A new dictionary or a long relocation can still require a full scan. Dense clusters can increase the number of nearby candidates. Device frame times and network response times require separate measurements.

## What to watch

- Approach several animals together. The leader looks at one, follows its movement and checks back with the explorer. Repeated sightings keep the original start time. Speech retains priority.
- Walk through rain into a finished shelter. The leader responds at its own position. Dry wind alone should never cause a shake. Check a curious and a tired leader in gentle snow. Reduced motion suppresses the new poses.
- Compare a storm behind two nearer signals with a historical storm. The first can still darken the view. The second should have no effect.

The production preview on loopback used an isolated Chrome context with remote calls and service workers blocked. The run showed the rain caption and both actors above the arena floor. Crossing the apron, returning, rotating, opening world status and reloading preserved the final coordinates. The HUD check covered 19 controls at 38 viewport sizes. Snow, shelter transitions and simultaneous wildlife sightings were exercised in automated logic tests. Physical phone, installed PWA and live multiplayer checks remain separate.
