import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

function rule(css: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "s"))?.[1] ?? "";
}

test("moving world-space signs use stable non-blurred surfaces", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const world = readFileSync("src/features/play/WildsWorldCanvas.tsx", "utf8");
  const environment = readFileSync("src/features/play/WildsEnvironment.tsx", "utf8");

  for (const selector of [
    ".wilds-world-label span",
    ".wilds-remote-nameplate",
    ".wilds-landmark-wayfinder"
  ]) {
    const declaration = rule(css, selector);
    assert.ok(declaration, `${selector} must have an authored surface`);
    assert.doesNotMatch(declaration, /(?:-webkit-)?backdrop-filter\s*:/, `${selector} must not live-blur while moving in 3D`);
  }

  assert.match(world, /className="wilds-remote-nameplate"[\s\S]*?occlude=\{false\}/);
  assert.match(environment, /<Html center distanceFactor=\{9\} occlude=\{false\} position=\{\[0, 6\.15, 0\]\}/);
});

test("companions identify themselves in speech without permanent tags over the party", () => {
  const field = readFileSync("src/features/play/WildsFieldCompanion.tsx", "utf8");
  const world = readFileSync("src/features/play/WildsWorldCanvas.tsx", "utf8");
  assert.doesNotMatch(field, /wilds-world-label|nameplate/);
  assert.match(field, /if \(hideLabel \|\| !line \|\| !active\) return null/);
  assert.match(field, /<strong>\{label\}/);
  assert.doesNotMatch(world.slice(world.indexOf("function IndependentCrewActor"), world.indexOf("const MeterLayout")), /<Html/);
});

test("a trainer keeps one overhead anchor across challenge range and names never scale into faces", () => {
  const world = readFileSync("src/features/play/WildsWorldCanvas.tsx", "utf8");
  const trainer = world.slice(world.indexOf("function TrainerExplorer"),world.indexOf("function isBattleTelemetryPhase"));
  assert.equal(trainer.match(/<Html\b/g)?.length, 1);
  assert.match(trainer, /disabled=\{!canChallenge\}/);
  assert.match(world, /translate3d\(-50%, calc\(-100% - 5px\), 0\)/);
  for (const label of ["wilds-world-label","wilds-trainer-challenge-anchor","wilds-remote-nameplate"]) {
    const anchor = world.match(new RegExp(`<Html [^>]*className="${label}"[^>]*>`))?.[0] ?? "";
    assert.match(anchor, /style=\{overheadLabel\}/);
    assert.match(anchor, /occlude=\{false\}/);
    assert.doesNotMatch(anchor, /center|distanceFactor/);
  }
});
