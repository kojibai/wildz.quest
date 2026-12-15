# Wildz Vault scale checks

## What travels in one image

For matching inventories of at least 128 cards, Wildz writes the exact ordered card sources once. Each run holds up to 128 cards. A run can span multiple compressed PNG chunks, each carrying up to 512 KiB of uncompressed bytes. The existing Receiz SDK Merkle and Fibonacci functions bind their order. The existing base proofs, carried appends, player digest and identity binding still determine acceptance. Different inventory revisions, subset exports and smaller Vaults retain the previous layout.

Older readers that require the entire inventory in the original header need an update to read the segmented layout. Keep the original sealed file when testing between versions.

## Reproduce locally

Run `pnpm test` to compile the test tree, then run the following commands from the repository root.

```sh
node --max-old-space-size=384 scripts/check-vault-source-scale.mjs 259
node --max-old-space-size=384 scripts/check-vault-source-scale.mjs 1000000
```

The small run passes the generated PNG through the ordinary Wildz importer too. The large probe writes a synthetic legacy inventory in batches, closes the file and starts a new process. It checks the PNG framing and CRCs, each child's proof and encounter order, the SDK index, the v2 base digest and the v3 player digest. It removes its temporary PNG afterward.

| Final local run | Result |
| --- | ---: |
| Distinct legacy cards verified | 1,000,000 |
| Source blocks | 7,813 |
| PNG bytes | 270,741,339 |
| Write time | 121.24 s |
| Verify time | 70.66 s |
| Verifier peak process RSS | 378,992 KiB |

These are single observations on the development Mac during other checks. The heap setting applies to V8 old space. Total process memory includes native buffers. A million richly customized cards with media could be much larger.

## Boundaries

The scale probe uses a streaming test harness for the inner PNG. Signing the whole image, initializing the full game roster and syncing a million cards on a phone remain unqualified. The normal importer still materializes the roster, and the server still reconstructs the full player JSON for convergence. The full importer opened 50,001 legacy cards from a 42,256,101-byte PNG in two development runs. Both retained every card in order and matched the player digest. The first took 42.8 seconds and ended at 1,075 MiB RSS. The final rerun during the production build took 55.3 seconds and ended at 1,027 MiB RSS. That memory cost remains significant.

The retained proof suite separately covers a signed 259-card round trip with history and media, plus missing, duplicate, reordered and changed source blocks. The signed player-state test sends a highly compressible 33 MiB media claim through the route with a simulated registry, checks that each distinct part is signed once and rejects reordered references. Neither test measures live upload time.

## Offline capture regression

After compiling the test tree, run `node scripts/prepare-capture-recovery.mjs`. Build Wildz and start it on 127.0.0.1 port 3197. Run `scripts/check-capture-recovery.js` with Playwright CLI in WebKit. The script uses a fresh mobile-sized context per case and prevents external API reads.

Before the dismissal change, a closed reward could reappear after reload and cover the controls. The UI now remembers the most recently dismissed discovery by player, encounter owner, hotspot and search time. It applies only to the revealed presentation. It cannot replace a held proof, skip sealing a capsule or grant a card. If site storage is unavailable, dismissal lasts only for the mounted game.

The local production check covered an interrupted capsule, an orphaned reveal, a sealed card, a simulated pending-inventory quota failure and a 1,001-card segmented Vault. The last case showed one reward and reopened with 1,002 cards. Desktop WebKit with mobile emulation does not measure a physical iPhone's memory budget.
