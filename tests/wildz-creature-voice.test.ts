import assert from "node:assert/strict";
import { test } from "node:test";
import { wildzNeuralVoiceDelivery, wildzStreamingVoiceProfile } from "../src/lib/receiz/wildz-voice-lock";
import { nextNeuralPhraseEnd } from "../src/features/play/creature-voice-playback";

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
