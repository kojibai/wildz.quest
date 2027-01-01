import { createRequire } from 'node:module';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
const version = JSON.parse(await readFile(require.resolve('@receiz/sdk/package.json'), 'utf8')).version;
const assets = {
  'sigil_proof.wasm': 'public/zk/document_seal_proof_js/sigil_proof.wasm',
  'document_seal_proof_final.zkey': 'public/zk/document_seal_proof_final.zkey',
  'kai_sigil_proof.wasm': 'public/zk/kai_sigil_proof.wasm',
  'kai_sigil_proof_final.zkey': 'public/zk/kai_sigil_proof_final.zkey'
};
const hashes = {};
for (const [source, target] of Object.entries(assets)) {
  const path = require.resolve(`@receiz/sdk/offline-resources/${source}`);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(path, target);
  hashes[target.replace(/^public/, '')] = createHash('sha256').update(await readFile(path)).digest('hex');
}
const sdkRequire = createRequire(require.resolve('@receiz/sdk/package.json'));
const browserVerifier = join(dirname(sdkRequire.resolve('snarkjs')), 'snarkjs.min.js');
// Match the pinned snarkjs package patch in the prebuilt browser bundle.
// Share only the initialized BN128 engine. Leave proving and all other
// operations alone, and fail closed if the upstream bundle changes.
const bundle = await readFile(browserVerifier, 'utf8');
const verification = 'c=await Je(i.curve),s=c.G1.fromObject(i.IC[0])';
const declaration = 'var Mi=Object.freeze({__proto__:null,fullProve:';
if (bundle.split(declaration).length !== 2 || bundle.includes('wildzBn128Engine') || bundle.split(verification).length !== 2 || !bundle.includes('async function Je(t,a){let e,o=a&&a.singleThread;'))
  throw Error("Review snarkjs Groth16 single-thread configuration for this SDK release");
const build = 'Je(i.curve,{singleThread:true})';
const engine = '(i.curve==="bn128"?(wildzBn128Engine??='+build+'.catch(error=>{wildzBn128Engine=undefined;throw error})):'+build+')';
const verifier = bundle.replace(declaration,'let wildzBn128Engine;'+declaration)
  .replace(verification, verification.replace('Je(i.curve)', engine));
await writeFile('public/snarkjs.min.js', verifier);
await copyFile(join(dirname(dirname(browserVerifier)), 'COPYING'), 'public/snarkjs.LICENSE.txt');
hashes['/snarkjs.min.js'] = createHash('sha256').update(verifier).digest('hex');
await writeFile('public/zk/receiz-offline-resources.json', JSON.stringify({ sdkVersion: version, sha256: hashes }, null, 2)+'\n');
