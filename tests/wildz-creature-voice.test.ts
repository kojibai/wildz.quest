import assert from "node:assert/strict";
import { test } from "node:test";
import { wildzNeuralVoiceDelivery, wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { nextConversationPhraseEnd, nextNeuralPhraseEnd } from "../src/features/play/creature-voice-playback";
import { momentCadence } from "../src/features/play/local-neural-voice";

test("proof signatures produce stable low-latency neural voice and articulation settings", () => {
  const signature = "expression:0123456789abcdef";
  const first = wildzStreamingVoiceProfile(signature);
  const replay = wildzStreamingVoiceProfile(signature);
  const other = wildzStreamingVoiceProfile("expression:fedcba9876543210");

  assert.deepEqual(first, replay);
  assert.notDeepEqual(first, other);
  assert.equal(first.schema, "receiz.wildz.proof_neural_voice.v1");
  assert.equal(first.engine, "receiz-v120-neural");
  assert.equal(first.signature, signature);
  assert.ok(first.seed >= 0 && first.seed <= 0xffff_ffff);
  assert.ok(first.rate >= .94 && first.rate <= 1.06);
  assert.ok(first.pitch >= .94 && first.pitch <= 1.06);
  assert.ok(first.volume >= .92 && first.volume <= .99);
  assert.ok(first.brightnessHz >= 1_400 && first.brightnessHz <= 3_600);
  assert.ok(first.mouthResponse >= .82 && first.mouthResponse <= 1.18);
});

test("creatures sharing a base timbre still have distinct repeatable neural styles", () => {
  const first = wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const second = wildzStreamingVoiceProfile("expression:0123476789abcdef");
  const gentle = wildzNeuralVoiceDelivery(first, "gentle");
  const mischievous = wildzNeuralVoiceDelivery(first, "mischievous");
  const otherGentle = wildzNeuralVoiceDelivery(second, "gentle");

  assert.deepEqual(gentle, wildzNeuralVoiceDelivery(wildzStreamingVoiceProfile(first.signature), "Gentle"));
  assert.equal(gentle.voice, otherGentle.voice);
  assert.notEqual(gentle.alternateShare, otherGentle.alternateShare);
  assert.ok(mischievous.rate > gentle.rate);
  assert.ok(mischievous.alternateShare < .25);
});

test("neural speech starts on a short complete phrase and preserves the full reply", () => {
  const text = "I feel close to you, and the forest is full of places we could explore together.";
  const end = nextNeuralPhraseEnd(text, 0, false);
  assert.equal(text.slice(0, end).trim(), "I feel close to you,");
  assert.equal(nextNeuralPhraseEnd(text, end, true), text.length);
  assert.equal(nextNeuralPhraseEnd("I feel close", 0, false), 0);
  const noPunctuation = "I want to explore the forest with you after the rain";
  const first = nextNeuralPhraseEnd(noPunctuation, 0, false);
  assert.ok(first <= 35);
  assert.equal(noPunctuation[first - 1], " ");
});

test("an open conversation reuses only exact dry phrases within its bounded speaker cache", async () => {
  const {createVoicePhraseCache, trimNeuralPadding} = await import("../src/features/play/creature-voice-playback");
  const phrases = createVoicePhraseCache();
  const voice = wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const controller = new AbortController();
  const signal = controller.signal;
  let renders = 0;
  const render = async () => {
    renders++;
    const samples = new Float32Array(24_000);
    samples.fill(.1,6000,18000);
    return {samples, sampleRate:24_000};
  };
  const first = await phrases("Hello!", voice, "gentle", signal, render);
  const repeated = await phrases("Hello!", voice, "gentle", signal, render);
  assert.equal(renders,1);
  assert.equal(repeated, first);
  const originalCadence = momentCadence(voice, 0);
  assert.equal(momentCadence(voice, 0), originalCadence);
  assert.notEqual(momentCadence(voice, 512), originalCadence);
  const trimmed = trimNeuralPadding(first.samples, first.sampleRate);
  assert.equal(trimmed.length, 12000 + 1080 + 2520);
  assert.equal(trimmed[1080],first.samples[6000]);
  const sentence = trimNeuralPadding(first.samples, 24000, "Ready?");
  const clause = trimNeuralPadding(first.samples, 24000, "Over here,");
  assert.equal(sentence.length, 12000 + 600 + 1560);
  assert.equal(clause.length, 12000 + 600 + 840);
  assert.equal(sentence[600], first.samples[6000]);
  assert.equal(first.samples.length,24000);
  assert.throws(()=>trimNeuralPadding(new Float32Array(800),24000),/silent_voice/);
  await phrases("Hello!",wildzStreamingVoiceProfile("expression:0123476789abcdef"),"gentle",signal,render);
  await phrases("Hello!",voice,"bold",signal,render);
  assert.equal(renders,3);
  for (const word of ["one","two","three","four"]) await phrases(word,voice,"gentle",signal,render);
  await phrases("Hello!",voice,"gentle",signal,render);
  assert.equal(renders,8);
  controller.abort();
  await phrases("cancel",voice,"gentle",signal,render);
  await phrases("cancel",voice,"gentle",new AbortController().signal,render);
  assert.equal(renders,10);
});

test("short sentences already available share one inference without waiting for a partial ending", () => {
  const line = "Come with me! I see a light. Let's go together.";
  assert.equal(nextNeuralPhraseEnd(line,0,false),line.length);
  const incomplete = "Right here. Can you see it? Look at";
  const end = nextNeuralPhraseEnd(incomplete,0,false);
  assert.equal(incomplete.slice(0,end),"Right here. Can you see it?");
  assert.equal(nextNeuralPhraseEnd(incomplete,end,false),end);
  assert.equal(nextNeuralPhraseEnd(incomplete,end,true),incomplete.length);
  assert.equal(nextNeuralPhraseEnd("Hello!",0,false),6);
});

test("short endings and complete clauses stay together across whitespace without delaying a live opening", () => {
  for (const line of [
    "I can hear you just fine.",
    "Come closer, the rain sounds so soft.  ",
    "I can hear it; the rain is right above us!\n",
    "There it is, right beside the river…” "
  ]) {
    assert.equal(nextNeuralPhraseEnd(line, 0, false), line.length);
    const suffix = "Follow me.";
    assert.equal(nextNeuralPhraseEnd(line + suffix, line.length, true), line.length + suffix.length);
  }
  const partial = "Come closer, the rain sounds";
  assert.equal(partial.slice(0, nextNeuralPhraseEnd(partial, 0, false)).trim(), "Come closer,");
  const long = "I remember us walking past the river together.";
  assert.equal(long.slice(0, nextNeuralPhraseEnd(long, 0, false)).trim(), "I remember us walking");
});

test("overlapping speech reuses only the same utterance and a failed render can be retried",async()=>{
  const {createVoicePhraseCache}=await import("../src/features/play/creature-voice-playback");
  const cache=createVoicePhraseCache();
  const voice=wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const one=new AbortController(),two=new AbortController();
  let calls=0;
  const render=async()=>{calls++;return {samples:new Float32Array(24),sampleRate:24000};};
  const first=cache("Here!",voice,"gentle",one.signal,render);
  const repeat=cache("Here!",voice,"gentle",one.signal,render);
  const other=cache("Here!",voice,"gentle",two.signal,render);
  one.abort();
  assert.equal(calls,2);
  assert.equal(await first,await repeat);
  assert.notEqual(await first,await other);
  await assert.rejects(cache("Where?",voice,"gentle",two.signal,async()=>{throw Error("retry");}),/retry/);
  await cache("Where?",voice,"gentle",two.signal,render);
  assert.equal(calls,3);
});

test("a hush stands alone between normal phrases, preserving words and punctuation",()=>{
  const line="Listen. Shhhhhh, a little bird.";
  const first=nextNeuralPhraseEnd(line,0,false);
  const end=nextNeuralPhraseEnd(line,first,false);
  assert.equal(line.slice(0,first).trim(),"Listen.");
  assert.equal(line.slice(first,end).trim(),"Shhhhhh,");
  assert.equal(line.slice(end,nextNeuralPhraseEnd(line,end,true)).trim(),"a little bird.");
  assert.equal(nextNeuralPhraseEnd("Shh",0,false),0);
  assert.equal(nextNeuralPhraseEnd("Shh",0,true),3);
  const phrase="Shells on shore!";
  assert.equal(nextNeuralPhraseEnd(phrase,0,true),phrase.length);
});

test("a prepared opening transfers once and only to the matching spoken words, voice and mood",async()=>{
  const {createConversationOpening,createVoicePhraseCache}=await import("../src/features/play/creature-voice-playback");
  const voice=wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const other=wildzStreamingVoiceProfile("expression:fedcba9876543210");
  const audio={samples:new Float32Array([1]),sampleRate:24000};
  const fresh={...audio,samples:new Float32Array([2])};
  for(const [words,profile,mood] of [["Hello!",voice,"quiet"],["Hey!",voice,"quiet"],["Hello!",other,"quiet"],["Hello!",voice,"bold"]] as const) {
    const opening=createConversationOpening(), controller=new AbortController();
    let signal:AbortSignal|undefined;
    opening.prepare("Hello!",voice,"quiet",async(_,s)=>{signal=s;return audio;});
    const take=opening.take(createVoicePhraseCache(),controller.signal);
    const match=words==="Hello!"&&profile===voice&&mood==="quiet";
    assert.equal(await take(words,profile,mood,controller.signal,async()=>fresh),match?audio:fresh);
    assert.equal(signal?.aborted,!match);
    assert.equal(await take("Afterwards.",voice,"quiet",controller.signal,async()=>fresh),fresh);
  }
  const opening=createConversationOpening(),controller=new AbortController();
  opening.prepare("Hello!",voice,"quiet",async()=>{throw Error("renderer stopped");});
  const retry=opening.take(createVoicePhraseCache(),controller.signal);
  assert.equal(await retry("Hello!",voice,"quiet",controller.signal,async()=>fresh),fresh);
  let aborted=false;
  opening.prepare("Hello!",voice,"quiet",async(_,s)=>{s.addEventListener("abort",()=>{aborted=true;});return audio;});
  opening.clear();
  assert.ok(aborted);
});

test("radio and call replies keep ordinary sentences together across commas and arriving deltas",()=>{
  for(const text of [
    "I feel close to you, and the forest is full of places we could explore together.",
    "I really love exploring with you and watching all the stars above the trees.",
    "Ari… The wind is coming from the valley."
  ]){
    assert.equal(nextConversationPhraseEnd(text,0,false),text.length);
    assert.equal(nextConversationPhraseEnd(text,0,true),text.length);
  }
  assert.equal(nextConversationPhraseEnd("I feel close to you, ",0,false),0);
  assert.equal(nextConversationPhraseEnd("Ari… ",0,false),0);
  assert.equal(nextConversationPhraseEnd("Shhh",0,false),0);
});

test("long conversations split at complete words, keep hush sounds separate and consume every word",()=>{
  const clause="Hi. We could follow the river all the way down to the edge of the valley,";
  const line=clause+" then climb up to the ridge where the sun is just starting to light up the trees.";
  const text=line+" Shhhh! "+line;
  const phrases:string[]=[];
  for(let i=0;i<text.length;){
    const end=nextConversationPhraseEnd(text,i,true);
    assert.ok(end>i && end-i<=128);
    phrases.push(text.slice(i,end).trim());
    i=end;
  }
  assert.equal(phrases[0],clause);
  assert.ok(phrases.includes("Shhhh!"));
  assert.equal(phrases.join(" "),text);
});

test("long sentences can replay within the same total voice cache budget", async()=>{
  const {createVoicePhraseCache}=await import("../src/features/play/creature-voice-playback");
  const cache=createVoicePhraseCache();
  const voice=wildzStreamingVoiceProfile("expression:0123456789abcdef");
  const signal=new AbortController().signal;
  let renders=0;
  const play=(words:string,seconds=7)=>cache(words,voice,"gentle",signal,async()=>{
    renders++;
    return {samples:new Float32Array(24000*seconds),sampleRate:24000};
  });
  const first=await play("one");
  assert.equal(await play("one"),first);
  await play("two");
  await play("three");
  assert.equal(renders,3);
  await play("four");
  assert.notEqual(await play("one"),first);
  assert.equal(renders,5);
  assert.notEqual(await play("oversized",25),await play("oversized",25));
  assert.equal(renders,7);
});
