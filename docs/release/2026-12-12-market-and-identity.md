# Market and Identity Record compatibility

## Save and restore

The app keeps its published Receiz 129.5.0 packages and existing SDK patch. The workspace update leaves Identity Record encoding, identity storage, Vault imports, upload handling, and restore implementations unchanged. The desktop plugin has a separate distribution described in [the integration notes](../MCP.md#checking-the-installed-release).

The local compatibility run used the 97-card fixture from Wildz commit `1d8dd1f6` and disposable keys. The old code created a player Identity Record PNG and a separate Identity Seal. The updated browser used the real file reader, identity repository, owner-state save and restore functions with an isolated IndexedDB database. The fixture allowed locally served app resources and blocked external and API reads.

| Check | Local result |
| --- | --- |
| Open the pre-update Identity Record | The browser decoded the 900 × 900 PNG. The key matched the verified account. All 97 cards verified. |
| Save and reload | The full inventory digest matched the prior reader. The selected creature, character digest, pending sync IDs, movement mode and mastery matched. |
| Upload again and reload | Inventory stayed at 97 with the same digest. |
| Attempt an incomplete upload | The reader rejected the truncated file. Reopening returned the same verified account and inventory. |
| Import a separate matching Identity Seal | Both builds selected the same different companion and retained all 97 cards. This differs from restoring the full player record. |
| History | Each living card binds the digest of its original legacy card. A separate fresh-process test retained the proof and player from a 301-event fixture. |

The executable [Vault regression](../../tests/wildz-full-vault-regression.test.ts) compares the full exported inventory after import and cold reopen, checks the active key, and follows every card back to its legacy proof. Legacy admission already adds a living history before player export. Compare the saved cards against that player inventory and the history roots against the earlier legacy cards.

## Commerce

- The browser fixture projected 20,000 creatures with 1,000 locked. Search reached the last creature. The selector mounted up to 40 options. Changing quantity cleared the prior price. The simulated listing received 10 timber units at 550 cents total.
- A local trade review with two creatures, a request and 0.012345 PHI reopened unchanged. With 10,000 creatures the median synchronous recipient input handler went from 2.51 ms to about 0.05 ms over 50 synthetic events in local Chromium. This excludes paint, network time and settlement.
- A valid saved deposit exposed one continuation. An uncertain checkout or a mismatched session exposed neither a payment link nor a new amount entry. The browser made no live payment requests.
- The Wallet version and Market layout fit viewport widths of 320, 390, 568 and 1,240 CSS pixels.

## Live boundary

The strict live diagnostic lacked the required environment. No live transfers, credits, purchases, listings, seals or deployments were performed. The [wardrobe sale boundary](../wildz-rarity.md#remaining-sale-boundary) still applies. Generating a house original does not authorize a sale.
