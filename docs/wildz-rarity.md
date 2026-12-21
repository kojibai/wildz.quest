# Wildz rarity

## Creature finds and growth

| Tier | Tickets per million | Base chance per eligible draw | Card finish |
| --- | ---: | ---: | --- |
| Trail | 978,989 | 97.8989% | Bronze |
| Uncommon | 20,000 | 1 in 50 | Silver |
| Rare | 1,000 | 1 in 1,000 | Gold or amber shimmer |
| Mythic | 10 | 1 in 100,000 | Violet shimmer or holographic Prism |
| Eternal | 1 | 1 in 1,000,000 | Holographic celestial foil |

The Vault and card backs show the effective chances by habitat. Unavailable tickets fall back to Trail. All finishes of a tier share its allocation. The odds printed on cards are current base rates for a whole tier. They describe neither historical supply nor the probability of an individual species, finish or successful capture.

A wild site draws once per explorer and physical slot. Time and Kai affinity influence the creature within the chosen tier. The habitat pool respects water and flight. A new starter has a separate draw keyed to its owner. Fixed landmarks, restored cards, transfers and fusion have no new wild draw.

After the level and bond requirements are met, the next form unlocks when an earned growth ordinal draws that form’s tier. The seed includes the card ID, target and ordinal. Reopening the panel, tapping Evolve again or changing owners gives no extra attempt. Retained living checkpoints preserve earlier qualifying wins. Existing cards retain their sealed forms and history.

The table in [wilds-rarity.ts](../src/features/play/wilds-rarity.ts) divides a million outcomes into disjoint intervals. The selector takes unsigned 32-bit words from a domain-separated SHA-256 digest, rejects the incomplete interval above the last whole million and uses the remainder. This is deterministic gameplay logic. Public inputs make draws reproducible and potentially predictable. These rates provide no global supply cap or anti-cheat guarantee.

## Explorer wardrobe

An edition ID derives from the original explorer’s creation digest, category and pattern. Its last 32 bits determine a stable score from 1 through 1,000. A style keeps its score across wearers. This scale is independent of creature odds.

| Score | Grade | Multiplier |
| ---: | --- | ---: |
| 1–500 | Trail | 1× |
| 501–800 | Uncommon | 1.5× |
| 801–950 | Rare | 3× |
| 951–990 | Mythic | 6× |
| 991–1,000 | Eternal | 12× |

Base prices are $0.99 for dye, $1.49 for trim, $1.99 for boots, $2.49 for haircuts and $3.99 for outfits. Each piece rounds to cents, with half cents rounded up. Verified owned pieces and original options are free to equip. Grades affect appearance only.

A saved preview stores choices on the device. It grants no ownership and reserves no stock. The wardrobe reads held originals through the existing Receiz bearer opener. A local design ID cannot enforce global one-of-one issuance. Studio sells new pieces directly to the explorer. Existing pieces retain their original ownership history.

## Buying a look

Wildz displays a local estimate in Φ and a smaller USD price. The buyer approves the exact Connect amount for the selected new pieces. Hosted checkout funds the buyer’s wallet in dollars, with any excess over the shortfall remaining in the wallet. Returning from checkout never approves the purchase.

Studio shows the card button only after an authenticated wallet read confirms a shortfall. The button names the exact deposit in dollars. Receiz Connect rechecks the wallet before opening checkout in the same tab. A change in the Φ rate can leave the deposit unchanged. If the dollar amount changes, Studio shows the new amount for approval. A missing or incomplete balance cannot stand in for an empty wallet.

The return link locates the saved order for the current explorer. Studio checks the original session and wallet credit before presenting a fresh purchase review. A cancellation can reopen the same unpaid session. A lost checkout reply cannot start a second deposit. The buyer must still confirm the exact payment to @wildz.

The [Studio route](../app/api/wilds/wardrobe/purchase/route.ts) rebuilds the selection from the buyer’s character. It uses the existing Redis service to serialize competing submissions for the same edition before payment. A lock conveys no ownership. The server checks the original sender-side Connect transfer to @wildz before requesting any seals. The authenticated buyer’s Receiz session issues each design directly into that buyer’s custody. No house inventory or house session participates. A retry uses the same order, transfer and per-piece native idempotency keys. The browser reopens all returned originals before storing the full set in one local transaction. The selected look reopens offline from those same bytes.

Photo Face is a separate $4.99 permanent upgrade for an identity, included while eligible for Premium. Only the local device stores the fitted image. The purchase contains no photo.

## Legacy house editions

The optional operator tools below are separate from Studio purchases.

The house starts with no stock. Anyone can select a preview in **Profile → Style explorer → For you** and expand **Design code**. The recipe contains the origin digest, category and pattern. It can be shared without sharing an original.

1. Connect the @wildz account with Receiz Record and Seal access. Choose an item, then open **Create house edition**. The house can preview a fresh variation of that pattern or paste a design code and select **Load preview**.
2. Check the model, grade, preview price and edition ID. **Seal for @wildz** requests one original. It performs no charge, listing or transfer.
3. The private route resolves the live cookie actor. It reconstructs the design and sends the portable bearer document to the SDK with the fixed house owner, stable bytes and an edition-specific idempotency key. The server and device each reopen the complete returned original independently.
4. The verified piece appears under **Owned**. Use **Private backup** on the selected piece to download the original. Keep it private. A bearer file can be claimed. Only a design code should be shared for preview.
5. If a reply is lost, use **Resume house edition** and **Retry exact edition**. The device saves the recipe before requesting the seal. A held original reopens locally. A known transfer prevents restoring the old house copy over the later owner.

The same authenticated issuer and design use the same native seal operation. That property covers issuance retries. It does not prove an edition remains unsold. A house Original is separate from proceeds. The primary seller in the preview is @wildz. No funds are routed by generation.

### Remaining resale boundary

Wildz's [market source selection and approval](../src/lib/receiz/wildz-market-source-journal-v128.ts) and [staged transfer verification](../src/features/play/wallet/wilds-wallet-staged-trade-types.ts) currently admit creature bearers or inventory and package sources. A clothing Original cannot pass as either. A wardrobe resale needs supported selection, exclusive reservation, exact seller and buyer approval, verified proceeds, private delivery, accepted ownership and retained buyer custody. An unattended purchase also requires a qualified seller mandate. See the [existing staged Market decision](receiz-decisions/2026-10-10-published-v128-staged-marketplace.md).

### Local wardrobe checkout coverage

The [wardrobe order flow](../src/features/wardrobe/checkout.ts) uses the existing Market quote and funding ports, Connect payment recovery, and verified bearer transfers. The [local scenarios](../tests/wildz-wardrobe.test.ts) exercise a multi-piece primary order, an interrupted claim, and a balance-funded resale. Run `pnpm test` and then `node --test .test-build/tests/wildz-wardrobe.test.js` to repeat the wardrobe cases.

The local peers in [the test fixture](../tests/support/wardrobe-checkout.ts) simulate reservations, approvals, signatures, wallet responses and checkout sessions. The tests also substitute the root verifier and claim replies. They check the SDK-derived ownership chain and exact retained bytes. They cannot establish live issuer uniqueness, two-device agreement, provider settlement or recovery of a claim whose successor never reached the device. A direct Studio order still needs live qualification with an authorized buyer and payment environment. Keep the fixture out of application code.
