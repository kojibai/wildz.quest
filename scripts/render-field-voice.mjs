// Run manually with Node 24 and ffmpeg (libmp3lame). No player records or remote models.
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, mkdtemp, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { env, Tensor, StyleTextToSpeech2Model, AutoTokenizer } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import { fieldLines, fieldMomentLines, workLines } from "../src/features/play/field-voice-lines.ts";

import { trailLessonLines, callBondLines, callAddressParts, callIntroductionLines, callContextLines, callFollowUpLines, callVoiceLines, callReplyLines, walkingReplyGroups, walkingReplyLines, trailAdviceLines, trailViewLines, trailMemoryLines } from "../src/features/play/call-voice-lines.ts";
import { weatherPhrases } from "../src/features/play/creature-weather-lines.ts";
import { phrasingLines } from "../src/features/play/creature-phrasing.ts";
import { callDetails, callDetailLines } from "../src/features/play/creature-call-lines.ts";
import { interests, interestLines } from "../src/features/play/creature-interest-lines.ts";
import { trailClips } from "../src/features/play/field-trail-lines.ts";
import { callRecallParts } from "../src/features/play/call-voice-lines.ts";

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
const renderer = new KokoroTTS(
  await StyleTextToSpeech2Model.from_pretrained(model,{dtype:"q8",device:"cpu",session_options:{intraOpNumThreads:2}}),
  await AutoTokenizer.from_pretrained(model)
);
const voices = ["af_heart","am_michael"];
const vectors = await Promise.all(voices.map(async name => new Float32Array(
  (await readFile(root + "/voices/" + name + ".bin")).slice().buffer)));
// Keep the optional moments independent so updates can reuse installed files.
const optional = [
  {flag:"--weather", filename:"call-weather-packs", lines:weatherPhrases, groups:6},
  {flag:"--phrasing", filename:"call-phrasing-packs", lines:phrasingLines, groups:6},
  {flag:"--details", filename:"call-detail-packs", lines:callDetailLines, groups:callDetails.length},
  {flag:"--interests", filename:"call-interest-packs", lines:interestLines, groups:interests.length},
  {flag:"--lessons", filename:"trail-lesson-packs", lines:trailLessonLines, groups:3},
  {flag:"--work", filename:"field-work-packs", lines:Object.values(workLines), groups:1},
  {flag:"--bond", filename:"call-bond-packs", lines:callBondLines, groups:4},
  {flag:"--addresses", filename:"call-address-packs", lines:callAddressParts, groups:1},
  {flag:"--recall", filename:"call-recall-packs", lines:callRecallParts, groups:1},
  {flag:"--introductions", filename:"call-introduction-packs", lines:callIntroductionLines, groups:2},
  {flag:"--context", filename:"call-context-packs", lines:callContextLines, groups:5},
  {flag:"--follow-ups", filename:"call-follow-up-packs", lines:callFollowUpLines, groups:3},
  {flag:"--memories", filename:"trail-memory-packs", lines:trailMemoryLines, groups:2},
  {flag:"--views", filename:"trail-view-packs", lines:trailViewLines, groups:2},
  {flag:"--advice", filename:"trail-advice-packs", lines:trailAdviceLines, groups:2},
  {flag:"--replies", filename:"call-reply-packs", lines:callReplyLines, groups:2},
  {flag:"--walking", filename:"walking-reply-packs", lines:walkingReplyLines, groups:walkingReplyGroups},
  {flag:"--calls", filename:"call-voice-packs", lines:callVoiceLines, groups:5},
  {flag:"--trails", filename:"field-trail-packs", lines:trailClips, groups:1},
  {flag:"--moments", filename:"field-moment-packs", lines:fieldMomentLines, groups:17}
].find(bank=>process.argv.includes(bank.flag));
const {filename,lines,groups} = optional ?? {
  filename:"field-voice-packs", lines:Object.values(fieldLines).flat(), groups:4
};
const onlyShare = Number(process.argv.find(arg=>arg.startsWith("--share="))?.slice(8));
const packs = [];
const reaction = await readFile("src/features/play/wilds-field-reaction.ts","utf8");
if ((!optional || optional.flag==="--moments") && lines.some(line=>!reaction.includes(JSON.stringify(line)))) throw Error("field line drift");
await mkdir("public"+path,{recursive:true});
const scratch = await mkdtemp(tmpdir()+"/wildz-field-");
const raw = scratch+"/line.f32";
const checkpoints = "tmp/field-render-"+digest(Buffer.concat([await readFile(import.meta.filename),Buffer.from(JSON.stringify([source,lines]))]));
await mkdir(checkpoints,{recursive:true});

for (const [base,voice] of voices.entries()) for (const share of [.05,.11,.17]) {
  if (onlyShare && share !== onlyShare) continue;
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
  // Keep groups interleaved. Reuse only byte-verified, complete checkpoints.
  for (let group=0;group<groups;group++) {
    const checkpoint = checkpoints+"/"+voice+"-"+share+"-"+group+".json";
    const prior = await readFile(checkpoint,"utf8").catch(()=>null);
    if (prior) {
      const record=JSON.parse(prior);
      const url=path+"/"+record.sha.slice(0,20)+".bin";
      const data=await readFile("public"+url).catch(()=>null);
      if (data && record.url===url && digest(data)===record.sha) {
        packs.push(record);
        continue;
      }
    }
    const clips=[];
    for (const line of lines.filter((_,i)=>i%groups===group)) {
      const samples = await renderer.generate(line,{voice});
      if (!samples.every(Number.isFinite) || !samples.some(x=>Math.abs(x)>.01) || samples.length>120000) throw Error(line);
      await writeFile(raw,samples);
      try {
        clips.push(execFileSync("ffmpeg",["-nostdin","-loglevel","error","-f","f32le","-ar","24000","-ac","1","-i",raw,
          "-map_metadata","-1","-c:a","libmp3lame","-b:a","80k","-f","mp3","pipe:1"],{timeout:15000}));
      } finally { await unlink(raw); }
    }
    let size=0;
    const ends=clips.map(clip=>size+=clip.length);
    const bytes=Buffer.concat(clips);
    const sha=digest(bytes);
    const url=path + "/" + sha.slice(0,20) + ".bin";
    await writeFile("public"+url, bytes);
    packs.push({voice,share,group,sha,url,ends});
    await writeFile(checkpoint,JSON.stringify(packs.at(-1)));
    console.log(voice,share,group,size);
  }
}
await renderer.model.dispose();
await rmdir(scratch);
const manifest={payload:source.payloadId,groups,lines,packs};
if (!onlyShare) {
  await writeFile("src/features/play/"+filename+".json",JSON.stringify(manifest,null,2)+"\n");
  if (!optional) {
    const sw = await readFile("public/sw.js","utf8");
    if (!sw.includes("const FIELD_VOICE_URLS = [")) throw Error("missing voice install list");
    await writeFile("public/sw.js",sw.replace(/const FIELD_VOICE_URLS = \[[^\]]*\];/,
      "const FIELD_VOICE_URLS = "+JSON.stringify(packs.map(pack=>pack.url), null, 2)+";"));
  }
}
