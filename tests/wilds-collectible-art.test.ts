import assert from 'node:assert/strict';
import {test} from 'node:test';
import sharp from 'sharp';
import {emptyAdventureCondition} from '../src/features/play/adventure/card-condition';
import {projectCreatureCapabilityIdentity,projectCreatureRuntimeCapabilities} from '../src/features/play/creature-capability-identity';
import {marketFixtureCards} from '../src/features/market/market-fixture-cards';
import {canonicalPortableCardJson,verifyAnyWildsCard} from '../src/features/play/portable-card';
import {currentLivingGenome} from '../src/features/play/living-card-proof';
import {renderHeartboundSvg} from '../src/features/play/heartbound-renderer';
import {projectCardCreatureLevelAppearance} from '../src/features/play/wilds-creature-level-appearance';
import {projectWildsCardArtHabitat,renderWildsCollectibleArt} from '../src/features/play/wilds-collectible-art';
import {renderWildsCardSvg,embedPortableCardInPng,readWildzProofAppendsFromPng,verifyPortableCardPng} from '../src/features/play/card-export';
import {wildsCardArtwork} from '../src/features/play/wilds-card-artwork';

test('portraits stay deterministic and leave the complete genome/proof history byte-exact',()=>{
 const seen=new Set<string>();for(const asset of marketFixtureCards){const before=canonicalPortableCardJson(asset),genome=currentLivingGenome(asset),art=wildsCardArtwork(asset);
  assert.equal(art,wildsCardArtwork(JSON.parse(before)));assert.equal(canonicalPortableCardJson(asset),before);assert.equal(verifyAnyWildsCard(asset).ok,true);
  assert.ok(art.includes(genome.identityAnchor));assert.match(art,/data-art-edition="wildz.collectible-portrait.v1"/);assert.match(art,/<radialGradient/);
  const habitat=projectWildsCardArtHabitat(asset,genome);assert.equal(habitat.source,'sealed-discovery-location');assert.equal(habitat.x,'identity' in asset.manifest.variant.traits?asset.manifest.variant.traits.identity.discovery.location.x:null);
  const exported=renderWildsCardSvg(asset);
  assert.match(exported,/data-edition="1\/1"/);
  const runtime=projectCreatureRuntimeCapabilities(projectCreatureCapabilityIdentity(asset),emptyAdventureCondition(asset.id));
  for(const ability of runtime.abilities)assert.ok(exported.includes('font-weight="900">'+ability.currentPower+'</text>'));
  assert.ok(exported.includes(renderWildsCollectibleArt(asset,{width:640,height:405})));seen.add(art);
 }assert.equal(seen.size,marketFixtureCards.length);
});

test('habitat paints the entire requested portrait frame without transparent side bands',async()=>{
 for(const size of [{width:640,height:405},{width:360,height:540},{width:560,height:440}]){
  const svg=renderWildsCollectibleArt(marketFixtureCards[0],size);
  const {data,info}=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,size.width);assert.equal(info.height,size.height);
  // The painted sky intentionally includes translucent light; empty viewport
  // bands have zero alpha and expose the card's flat backing instead.
  const transparentPixel=data.findIndex((alpha,index)=>index%info.channels===info.channels-1&&alpha===0);
  assert.equal(transparentPixel,-1,`${size.width}×${size.height} habitat must cover every portrait pixel`);
 }
});

test('portrait viewports cover scenery while fitting the complete anatomy independently',()=>{
 const art=renderWildsCollectibleArt(marketFixtureCards[0],{width:640,height:405});
 assert.match(art.slice(0,art.indexOf('>')),/viewBox="0 0 640 405"/);
 for(const layer of ['habitat-back','habitat-front']){
  const viewport=art.match(new RegExp(`<svg\\b[^>]*data-art-layer="${layer}"[^>]*>`))?.[0];
  assert.ok(viewport,`${layer} needs its own portrait viewport`);
  assert.match(viewport,/width="640" height="405"/);
  assert.match(viewport,/viewBox="0 0 560 440"/);
  assert.match(viewport,/preserveAspectRatio="xMidYMid slice"/);
 }
 const creature=art.match(/<svg\b[^>]*data-art-layer="creature"[^>]*>/)?.[0];
 assert.ok(creature);
 assert.match(creature,/width="640" height="405"/);
 assert.match(creature,/viewBox="0 0 560 440"/);
 assert.match(creature,/preserveAspectRatio="xMidYMid meet"/);
 assert.ok(art.indexOf('data-art-layer="habitat-back"')<art.indexOf('data-art-layer="creature"'));
 assert.ok(art.indexOf('data-art-layer="creature"')<art.indexOf('data-art-layer="habitat-front"'));
 const ids=[...art.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(new Set(ids).size,ids.length,'shared paints must have a single definition');
 for(const reference of art.matchAll(/url\(#([^)]+)\)/g))assert.ok(ids.includes(reference[1]),`missing paint ${reference[1]}`);
});

test('habitat-free portraits keep the historical full-body geometry and centered framing',()=>{
 for(const asset of marketFixtureCards){
  const genome=currentLivingGenome(asset),growth=projectCardCreatureLevelAppearance(asset);
  const historical=renderHeartboundSvg(genome,'card',{width:640,height:405,title:asset.manifest.name,fit:'full-body',levelAppearance:growth});
  const art=renderWildsCollectibleArt(asset,{width:640,height:405,habitat:false});
  assert.doesNotMatch(art,/data-art-layer="habitat-/);
  assert.match(art,/<svg\b[^>]*data-art-layer="creature"[^>]*preserveAspectRatio="xMidYMid meet"/);
  assert.match(historical.slice(0,historical.indexOf('>')),/viewBox="0 0 560 440"/);
  for(const geometry of historical.matchAll(/\b(?:d|transform|transform-origin)="[^"]*"/g))assert.ok(art.includes(geometry[0]),`lost anatomy ${geometry[0]}`);
 }
});

test("collectible pose and material survive saved PNG verification and exact history reopen", async () => {
  for (const asset of marketFixtureCards) {
    const before = canonicalPortableCardJson(asset);
    const portrait = wildsCardArtwork(asset);
    const svg = renderWildsCardSvg(asset);
    assert.ok(svg.includes(portrait));
    assert.match(portrait,/data-portrait-build="plush"/);
    assert.match(portrait,/translate\(280 228\) scale\([\d.]+\) translate\(-280 -220\)/);
    assert.doesNotMatch(svg,/NaN|undefined|<filter\b|<image\b/);
    const raster = await sharp(Buffer.from(svg)).png().toBuffer();
    assert.ok(svg.includes('data-card-metal="'+asset.manifest.foil+'"'));
    assert.ok(svg.indexOf('data-card-metal=') < svg.indexOf('data-art-edition='));
    // Render the live portrait at print scale. Exclude the stamped frame.
    const window = {left:72,top:208,width:606,height:310};
    const reference = `<svg xmlns="http://www.w3.org/2000/svg" width="750" height="1050"><g transform="translate(55 164)">${portrait}</g></svg>`;
    const live = await sharp(Buffer.from(reference)).extract(window).ensureAlpha().raw().toBuffer();
    const saved = await sharp(raster).extract(window).ensureAlpha().raw().toBuffer();
    let drift = 0;
    for (let i=0; i<saved.length; i++) drift+=Math.abs(saved[i]-live[i]);
    assert.ok(drift/saved.length<.01, "foil must stay off the creature and habitat");
    const png = embedPortableCardInPng(raster,asset);
    const result = verifyPortableCardPng(png);
    assert.ok(result.ok);
    const append = readWildzProofAppendsFromPng(png).find(entry => entry.kind === 'card');
    const current = append && 'asset' in append ? append.asset : result.asset;
    assert.ok(current && verifyAnyWildsCard(current).ok);
    assert.equal(canonicalPortableCardJson(current),before);
    assert.equal(canonicalPortableCardJson(asset),before);
    assert.equal(renderWildsCardSvg(current),svg);
  }
});

test("reopened portraits retain the field motifs and only the raised paws show pads", async () => {
  const {motifs} = await import("../src/features/play/wilds-portrait-motifs");
  for (const card of marketFixtureCards) {
    const reopened = JSON.parse(canonicalPortableCardJson(card));
    const genome = currentLivingGenome(reopened);
    const portrait = wildsCardArtwork(reopened);
    const mark = genome.presentation!.markings;
    if (/forehead|chest/.test(mark.placement)) assert.ok(portrait.includes(`d="${motifs[mark.topology]}"`));
    assert.equal(portrait.match(/fill="url\(#[^)"]+-skyglint\)"/g)?.length,2);
    const pads = portrait.match(/fill="url\(#[^)"]+-pad\)"/g) ?? [];
    assert.equal(pads.length, genome.surface.kind === "fur" ? 1 : 0);
    assert.equal(wildsCardArtwork(card),portrait);
  }
});
