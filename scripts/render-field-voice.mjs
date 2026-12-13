// Run manually with Node 24 and ffmpeg (libmp3lame). No player records or remote models.
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { env, Tensor } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import { fieldLines } from "../src/features/play/field-voice-lines.ts";

const model = "onnx-community/Kokoro-82M-v1.0-ONNX";
const root = "public/models/" + model;
const path = "/models/" + model + "/field";
const digest = data => createHash("sha256").update(data).digest("hex");
const source = JSON.parse(await readFile(root + "/wildz-manifest.json","utf8"));
for (const [file,sha] of Object.entries(source.files)) {
  if (digest(await readFile(root + "/" + file)) !== sha) throw Error(file);
}
env.allowRemoteModels = false;
env.localModelPath = process.cwd() + "/public/models/";
const renderer = await KokoroTTS.from_pretrained(model,{dtype:"q8",device:"cpu"});
const voices = ["af_heart","am_michael"];
const vectors = await Promise.all(voices.map(async name => new Float32Array(
  (await readFile(root + "/voices/" + name + ".bin")).slice().buffer)));
const lines = Object.values(fieldLines).flat();
const packs = [];
const groups = 4;
const reaction = await readFile("src/features/play/wilds-field-reaction.ts","utf8");
if (lines.some(line=>!reaction.includes(JSON.stringify(line)))) throw Error("field line drift");
await mkdir("public"+path,{recursive:true});

for (const [base,voice] of voices.entries()) for (const share of [.05,.11,.17]) {
  // Same row and linear vector interpolation as the live worker. Unit speed
  // lets the game perform the leader's actual rate and moment at playback.
  renderer.generate_from_ids = async input => {
    const offset = Math.min(Math.max(input.dims.at(-1)-2,0),509)*256;
    const style = Float32Array.from({length:256},(_,i)=>{
      const x = vectors[base][offset+i];
      return x + (vectors[1-base][offset+i]-x)*share;
    });
    const {waveform} = await renderer.model({input_ids:input,style:new Tensor("float32",style,[1,256]),
      speed:new Tensor("float32",new Float32Array([1]),[1])});
    return waveform.data;
  };
  const parts = [];
  for (const line of lines) {
    const samples = await renderer.generate(line,{voice});
    if (!samples.every(Number.isFinite) || !samples.some(x=>Math.abs(x)>.01) || samples.length>120000) throw Error(line);
    const encoded = execFileSync("ffmpeg",["-loglevel","error","-f","f32le","-ar","24000","-ac","1","-i","pipe:0",
      "-map_metadata","-1","-c:a","libmp3lame","-b:a","80k","-f","mp3","pipe:1"],{input:samples});
    parts.push(encoded);
  }
  // Interleave topics so a cold request only needs about 225 KB and the
  // filename carries no text or private state.
  for (let group=0;group<groups;group++) {
    const clips=parts.filter((_,i)=>i%groups===group);
    let size=0;
    const ends=clips.map(clip=>size+=clip.length);
    const bytes=Buffer.concat(clips);
    const sha=digest(bytes);
    const url=path + "/" + sha.slice(0,20) + ".bin";
    await writeFile("public"+url, bytes);
    packs.push({voice,share,group,sha,url,ends});
    console.log(voice,share,group,size);
  }
}
const manifest={payload:source.payloadId,groups,lines,packs};
await writeFile("src/features/play/field-voice-packs.json",JSON.stringify(manifest,null,2)+"\n");
const sw = await readFile("public/sw.js","utf8");
if (!sw.includes("const FIELD_VOICE_URLS = [")) throw Error("missing voice install list");
await writeFile("public/sw.js",sw.replace(/const FIELD_VOICE_URLS = \[[^\]]*\];/,
  "const FIELD_VOICE_URLS = "+JSON.stringify(packs.map(pack=>pack.url), null, 2)+";"));
