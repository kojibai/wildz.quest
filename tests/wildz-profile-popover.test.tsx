import { prepareTestKai } from "./support/prepare-receiz-kai";
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { WildzProfileSheet } from '../src/features/profile/WildzProfileSheet';
import { createOwnerPublicWildzProfile } from '../src/features/profile/public-profile';
import { sealCollectedCard } from '../src/features/play/portable-card';

await prepareTestKai();

const asset = sealCollectedCard({ capturedAt: '2026-10-07T12:00:00.000Z', encounterId: 'profile-opening-regression', formId: 'mintcub-1', ownerReceizId: 'owner:profile-popover' });
const profile = createOwnerPublicWildzProfile({ username: 'profile-owner', displayName: 'Profile Owner', assets: [asset] });

// Catch full card mounting before the actual explorer menu and verified card action can paint.
test('the opening explorer profile exposes real metadata and card actions without mounting full card detail', () => {
  const markup = renderToStaticMarkup(<WildzProfileSheet profile={profile} vaultAssets={[asset]} />);
  assert.match(markup, /Profile Owner/);
  assert.match(markup, /1 verified card/);
  assert.ok(markup.includes(`Open ${asset.manifest.name} market card`));
  assert.doesNotMatch(markup, /href="\/cards\//);
  assert.match(markup, /data-profile-preview="deferred"/);
  assert.doesNotMatch(markup, /wilds-collectible-card/);
});

// Catch a retained closed menu keeping focusable actions or evaluating the live gameplay readout.
test('a retained closed explorer profile is hidden and inert without reading gameplay body state', () => {
  let bodyReads = 0;
  const markup = renderToStaticMarkup(<WildzProfileSheet active={false} profile={profile} vaultAssets={[asset]} bodyState={() => { bodyReads++; return { energy: 100 }; }} />);
  assert.equal(bodyReads, 0);
  assert.match(markup, /class="wildz-profile-sheet" hidden="" aria-hidden="true" inert=""/);
  assert.ok(markup.includes(`Open ${asset.manifest.name} market card`), 'the existing card action DOM remains available for reopening');
  assert.doesNotMatch(markup, /wilds-collectible-card/);
});

test('only owner profiles show labeled game controls and restore stays available without signing', () => {
  const markup = renderToStaticMarkup(<WildzProfileSheet profile={profile} editable signingAvailable={false}
    onAuthenticateIdentitySeal={async () => {}} onSaveIdentitySeal={async () => { throw Error('unexpected save'); }} />);
  const actions = markup.match(/<section class="wildz-profile-action-rail".*?<\/section>/s)?.[0];
  assert.ok(actions);
  const buttons = actions.match(/<button\b.*?<\/button>/gs);
  assert.deepEqual(buttons?.map(button => button.replace(/<[^>]*>/g, '').trim()), ['Share', 'Copy', 'Restore', 'Save game']);
  assert.doesNotMatch(buttons![2]!, / disabled=/);
  assert.match(buttons![2]!, /lucide-upload/);
  assert.match(buttons![3]!, / disabled=/);
  assert.match(buttons![3]!, /lucide-download/);
  assert.doesNotMatch(actions, /lucide-loader|lucide-check/);
  const visitor = renderToStaticMarkup(<WildzProfileSheet profile={profile} />);
  assert.doesNotMatch(visitor, /data-action="(?:restore|save)"/);
});
