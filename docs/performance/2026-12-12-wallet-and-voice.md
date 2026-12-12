# Wildz wallet and creature conversation checks

## Ledger

WildsWalletLedger uses the records already passed to the wallet. Opening an entry mounts its detail view. Local verification runs on demand through verifyAnyWildsCard, verifyWildsMaterialLot, verifyWildsResourceLot or verifyWildsStewardPhiAward. A positive result covers the held record. It conveys no independent authority over settlement, identity or ownership. A ledger view has no fetch, subscription or polling cycle.

The card view reads the carried history and revision arrays one position at a time. It shows legacy checkpoint status when present. The digest search accepts at least eight hex digits and checks current record digests, including the current card seal, history head, projection, genome and artwork. It does not walk every historical event on each keystroke. Copy uses an explicit selection of fields from the visible view. Observer text, full artifacts, signing material and payment locators stay out of the detail export.

WalletLedgerEntryProjection omits the signed receipt. The payment view displays what the feed carries and explains the limit. No remote fetch is required to open a local record. Historical times without a valid coordinate remain unknown.

The overview selects three records in one pass and the full ledger renders 20 rows per page. Both derive full Kai Klok labels only for visible rows. The cold reopen test serializes and reads back a living card, compares the original head and predecessor, and rejects an altered copy. A separate test checks the 10,000-entry view. These tests cover rendering and integrity, independent of device refresh rate.

## Sends and funding

Each adjustable material or food quantity resolves to distinct held IDs before confirmation. The shared native package limit is 64 members. Larger selections become independent offers reviewed together and submitted sequentially. The recipient accepts each offer. Partial completion is possible. A lost reply halts the sequence. Only explicitly retryable results allow continuation with the same remaining attempt identifiers. Existing capacity, byte, approval, ownership and settlement rules still apply. Individual cards, packaged resources and sealed honey lots retain their exact boundaries.

A pending card deposit may recheck the original checkout up to three times while the funding panel is visible. This is separate from Ledger. The payment form displays the remaining balance in exact micro-PHI arithmetic. Market copy distinguishes approval, payment uncertainty and delivery.

## Local browser scope

The Playwright CLI used an isolated production build of the actual wallet components in Chrome. Local fixtures supplied the balance, recipient, transfer responses, QR locator and asset-send callback. No money, custody, messages or real credentials moved. The fixture exercised an individual creature, 140 unique timber IDs in groups of 64, 64 and 12, 23 stone, over-limit and self-send rejection, a below-minimum deposit, a preset, a simulated 1.000001 PHI payment and QR rendering. The wallet tests also cover interrupted delivery, payment recovery and recipient approval. Live checkout, webhook credit, market settlement and two real accounts require separate qualification.

## Creature voice

Previously an interrupted line could leave an inference blocking the next reply. The local renderer cancels stale work and retires a busy worker only when no other request needs it. Shorter first phrases reduce work before sound. Quick voice opts into the existing compact synthesizer. It sounds different from the default neural voice. Both use the existing creature identity. The offline conversation test covered a shared greeting, agreement, sadness and a follow-up.

| Local Chrome observation | Time to first scheduled sound |
| --- | --- |
| Prepared WASM, first sample before changes | 3,773 ms |
| Prepared WASM, same sample after changes | 2,643 ms |
| Quick voice, seven local samples | 1.1 to 21.8 ms |
| Neural playback after a cached offline reload | 3,449 ms |

These are diagnostic runs on one machine. The first phrase and timing vary with the line. The default neural path still misses the 300 ms target. Browser scheduling excludes speaker output latency. Physical iOS, installed PWA and live remote conversation timing remain unmeasured.

## Review basis

Used the installed Receiz 129.5.0 contracts, source and history continuity laws, wallet projections and existing native verifiers. Reviewed Three.js UI patterns, game UI quality, mobile input, responsive fit, HUD readability, audio workflows and performance profiling. The local audio used existing bundled voices and synthesizer. No new media or third-party generation was needed.

## Scale and offline inspection

The mobile wallet fixture included a locally admitted card with a training event appended through appendLivingCardHistory. With Chrome offline, the second event's predecessor matched the first event's digest. Returning to event two by number showed training as the origin. A valid card passed and a deliberately invalid material record failed. Chrome recorded zero requests during expansion, local verification, digest lookup, history and revision inspection, search and paging. All six wallet tabs opened without horizontal panel overflow at 320 × 568, 844 × 390 and 1280 × 850.

Trade previously mounted every matching checkbox. It now mounts at most 96 choices per page, filters the full available selection, and keeps exact selections independent of page position. For 10,000 synthetic creature choices, three Node renderToStaticMarkup runs measured 156, 119 and 106 ms before paging and 51, 18 and 18 ms with paging. Generated markup fell from 1,628,695 to 16,465 characters. These samples measure the picker render only. They do not predict frame time, signing time or a live transfer.
