// Run after pnpm test. Only synthetic, ephemeral local identity and assets.
import assert from 'node:assert/strict'
import {createReceizIdentityKeyFile} from '@receiz/sdk'
import {initialPlayState} from '../.test-build/src/features/play/game-state.js'
import {sealCollectedCard} from '../.test-build/src/features/play/portable-card.js'
import {createRetainedPortableVaultWriter} from '../.test-build/src/features/play/card-export.js'
import {prepareWildzPlayerPlayState} from '../.test-build/src/features/identity/wildz-restore.js'
import {createWildzIdentityBoundPreparedVault} from '../.test-build/src/lib/receiz/wildz-identity-vault-binding.js'
import {requireWildzIdentityBindingFromEnvelope} from '../.test-build/src/lib/receiz/wildz-identity-binding.js'
import {splitWildzPngEnvelope} from '../.test-build/src/lib/receiz/wildz-png-envelope.js'
import {extractVerifiedWildzCards} from '../.test-build/src/lib/receiz/wildz-cross-platform-cards.js'
import {packWildzCardSealPayload,unpackWildzCardSealPayload} from '../.test-build/src/lib/receiz/wildz-card-seal-payload.js'
const count=Number(process.argv[2]??256)
assert.ok(Number.isSafeInteger(count)&&count>0&&count<=10000)
const {keyFile}=await createReceizIdentityKeyFile({owner:{uid:'pressure-test',username:'keeper'}})
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
const exportedAt='2026-09-15T00:00:00.000Z'
const inventory=Array.from({length:count},(_,i)=>sealCollectedCard({formId:'mintcub-1',ownerReceizId:'keeper',encounterId:'pressure:'+i,capturedAt:exportedAt}))
const writer=createRetainedPortableVaultWriter()
for(let turn=0;turn<2;turn++){
 const player={x:turn*11,z:turn*21}
 const input={playerId:'keeper',exportedAt,playState:{...initialPlayState,inventory,player,selectedAssetId:inventory[0].id},settings:{avatarStyle:null,movementMode:'walk',audio:{}},personalEvents:[],canonicalCursor:{worldId:'wilds:global:v3',revision:0,eventId:null},receipts:[]}
 const result={count,turn}
 let t=performance.now()
 const lap=k=>{const end=performance.now();result[k]=Math.round(end-t);t=end}
 const {prepared}=writer.prepare(png,inventory,input)
 lap('prepareMs')
 const bytes=await createWildzIdentityBoundPreparedVault({prepared,keyFile})
 lap('bindMs')
 const packed=await packWildzCardSealPayload(bytes)
 lap('packMs')
 assert.deepEqual(await unpackWildzCardSealPayload(packed),bytes)
 lap('unpackMs')
 const uploaded=new Uint8Array(await new File([bytes],'seal.png',{type:'image/png'}).arrayBuffer())
 assert.equal((await requireWildzIdentityBindingFromEnvelope(uploaded)).keyId,keyFile.keyId)
 lap('fileAndBindingMs')
 const {assets,player:payload}=extractVerifiedWildzCards({pngBasis:splitWildzPngEnvelope(uploaded).pngBasis,verifiedPortableSnapshot:null,restoredVaultFiles:[]})
 lap('extractMs')
 const restored=prepareWildzPlayerPlayState(payload,assets)
 lap('restoreMs')
 assert.deepEqual(restored.player,player)
 assert.deepEqual(restored.inventory.map(c=>c.id).sort(),inventory.map(c=>c.id).sort())
 console.log(JSON.stringify({...result,bytes:bytes.length,peakKiB:process.resourceUsage().maxRSS}))
}
